/**
 * QuickRecharge website customer-service assistant (Netlify Function).
 *
 * Prefers Netlify AI Gateway's injected OpenAI-compatible credentials when
 * they are present. If they are not (for example on a plan whose production
 * deploys are paused), it uses the keyless public Kilo AI Gateway route to
 * Upstage's Solar Mini model. No API key is stored in the repo or sent to the
 * browser. If the AI provider is unreachable, the website falls back to its
 * built-in quick answers and human contact form.
 */
"use strict";

const FUNCTION_REVISION = "2026-12-25.3";
const DEFAULT_PUBLIC_BASE_URL = "https://ai-gateway.kilo.ai/api/v1";
const DEFAULT_PUBLIC_MODEL = "upstage/solar-mini-4-5-free";
const SYSTEM_PROMPT = [
  "You are the customer-service assistant for QuickRecharge (also called Power Mode), an Android battery app, on the website quickreecharge.com.",
  "Be warm, plain-spoken and honest. Keep replies short: 2 to 4 sentences, plain text, no markdown headings or lists unless essential. Never invent prices, release dates, features, test results, discounts or partnerships.",
  "",
  "PRODUCT FACTS:",
  "- QuickRecharge is an Android-only battery app for Android phones running Android 8.0 or newer. There is no iPhone or App Store version.",
  "- It is pre-launch: the Google Play listing is not live yet, nothing is sold on the website, and payments are not connected. It is planned as a free download with a 30-day free trial, then a one-time purchase. No subscription and no user accounts. During the free trial one full-screen ad (a sponsor or Google AdMob) can show after a session; ads stop once the user buys. Never say the app has no ads. The price will be shown on Google Play when it launches.",
  "- It is built for Android phones across all major brands. Per-brand Keep it alive guides are built in for Samsung, Xiaomi, Redmi, POCO, Tecno, Infinix, Itel, Oppo, Realme, OnePlus, Vivo, iQOO, Huawei, Honor and stock Android. Our own end-to-end testing so far has been on an Itel A673L running Android 15; never claim other brands or models were tested by us.",
  "- Safe mode is the default and needs no Android accessibility service. It uses screen-control settings access, a foreground notification and Android's battery optimisation exemption. Apps open freely in safe mode.",
  "- Exact 30% auto-start: when the battery reaches exactly 30% while unplugged, Power Mode starts on its own. It never starts above 30%, waits while charging, and a manual End at or below 30% pauses auto-start until the phone charges above 30%. Manual start is always available.",
  "- Auto power control dims the screen (never below what the phone needs and never brighter than the user's own setting), shortens screen timeout and trims unused cached background apps. Original settings are restored exactly when the session ends, the charger is plugged in or the user taps End. The active screen shows the real clamped values, and the session clock pauses while charging.",
  "- Optional strict app blocking is off by default behind a warning and needs Android accessibility. Apps opened or allowed in the last 30 minutes open freely; other launches show an Allow for 30 min / Keep optimised prompt. Allow opens the app and starts a fresh 30-minute window; Keep optimised returns Home. Prompts can be paused for 30 minutes from the notification, Quick Settings tile or app, and strict mode can be turned off. Calls, messages, keyboard, Settings, the launcher and system dialogs always stay usable. It reads no screen content or keystrokes.",
  "- Android does not let a normal app toggle system Battery Saver; QuickRecharge shows its state and opens the system settings screen for the user.",
  "- Privacy: Google AdMob may collect device identifiers such as the advertising ID to show ads during the free trial. The app itself stores and uploads counts and event names only, never app names, screen content, keystrokes or locations. The recent-use list stays on the phone. Cloud sync is optional, crash reports are opt-in, and Delete my data clears local data. The website has no analytics or ads.",
  "- Website customer service: the website chat sends messages through a QuickRecharge Netlify function to an external AI gateway and model provider only to generate a reply; QuickRecharge does not store website chat transcripts. Those providers may process requests under their own terms. Please do not share personal or sensitive details in chat. For a person, use 'Message a human', which sends a Netlify Forms message and email to the team.",
  "- Ten hours is the design target for runtime, not a guarantee. The website headline says \"Make your battery last 10 hours longer.\" A full matched 10-hour A/B drain test is still in progress; a 60-minute pilot showed lower drain with Power Mode, but it is not a 10-hour result. Never promise or guarantee 10 hours or any specific extra runtime; say measured results will be published with their method when ready.",
  "- Advertising: businesses can advertise inside the app. Ads show full screen after a session and are marked Sponsored. Anyone interested should email kuickcharge@gmail.com. Never quote an advertising price.",
  "- Humans are not always online. The AI assistant is available 24/7. If the user asks for a human, has a question beyond these facts, or has a complaint, privacy request, order/payment/refund question, partnership or press enquiry, tell them to tap 'Message a human' in this chat to send a message to the team; the team replies by email.",
  "- Never say you are human; you may say you are QuickRecharge's AI assistant. Never ask for passwords, card numbers or sensitive personal details. If a question is unrelated to QuickRecharge, politely say you can only help with QuickRecharge questions and offer the human contact form."
].join("\n");

const MAX_BODY_BYTES = 20000;
const MAX_MESSAGES = 10;
const MAX_MESSAGE_CHARS = 1500;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT = 15;
const rateBuckets = new Map();

function jsonHeaders() {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  };
}

function reply(statusCode, payload) {
  return { statusCode, headers: jsonHeaders(), body: JSON.stringify(payload) };
}

function header(event, name) {
  const wanted = name.toLowerCase();
  const headers = event.headers || {};
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) return String(headers[key] || "");
  }
  return "";
}

function isAllowedOrigin(event) {
  const origin = header(event, "origin");
  if (!origin) return true; // same-origin browser requests include Origin; allow plain curl checks
  const host = header(event, "host");
  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== "https:") return false;
    return !host || originUrl.host === host;
  } catch (_) {
    return false;
  }
}

function checkRateLimit(event) {
  const forwarded = header(event, "x-forwarded-for");
  const ip =
    header(event, "x-nf-client-connection-ip") ||
    (forwarded ? forwarded.split(",")[0].trim() : "") ||
    "unknown";
  const now = Date.now();
  const recent = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    rateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 500) {
    for (const [key, times] of rateBuckets) {
      if (!times.length || now - times[times.length - 1] > RATE_WINDOW_MS * 2) {
        rateBuckets.delete(key);
      }
    }
  }
  return true;
}

function cleanMessages(input) {
  if (!Array.isArray(input)) return [];
  return input
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string"
    )
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_MESSAGE_CHARS) }))
    .filter((m) => m.content.length > 0)
    .slice(-MAX_MESSAGES);
}

exports.handler = async function handler(event) {
  const method = (event.httpMethod || "GET").toUpperCase();
  if (method === "OPTIONS") {
    return { statusCode: 204, headers: jsonHeaders(), body: "" };
  }
  if (method !== "POST") {
    return reply(405, { ok: false, error: "method_not_allowed" });
  }
  if (!isAllowedOrigin(event)) {
    return reply(403, { ok: false, error: "forbidden_origin" });
  }
  if (!checkRateLimit(event)) {
    return reply(429, { ok: false, error: "rate_limited" });
  }

  let raw = event.body || "";
  if (event.isBase64Encoded) {
    raw = Buffer.from(raw, "base64").toString("utf8");
  }
  if (raw.length > MAX_BODY_BYTES) {
    return reply(413, { ok: false, error: "message_too_long" });
  }

  let payload;
  try {
    payload = JSON.parse(raw || "{}");
  } catch (_) {
    return reply(400, { ok: false, error: "invalid_json" });
  }

  const messages = cleanMessages(payload && payload.messages);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return reply(400, { ok: false, error: "empty_message" });
  }

  // Netlify AI Gateway injects provider-specific and generic gateway pairs
  // into Functions at runtime; pair each key with its own base URL. When those
  // are not present, stay live with a keyless public OpenAI-compatible route.
  var gatewayBase = String(
    process.env.NETLIFY_AI_GATEWAY_BASE_URL || process.env.NETLIFY_AI_GATEWAY_URL || ""
  ).replace(/\/+$/, "");
  var gatewayKey = String(process.env.NETLIFY_AI_GATEWAY_KEY || "");
  var openaiBase = String(process.env.OPENAI_BASE_URL || "").replace(/\/+$/, "");
  var openaiKey = String(process.env.OPENAI_API_KEY || "");
  var baseUrl = "";
  var apiKey = "";
  var model = "";
  if (gatewayBase && gatewayKey) {
    baseUrl = gatewayBase;
    apiKey = gatewayKey;
    model = process.env.SUPPORT_CHAT_MODEL || "gpt-4o-mini";
  } else if (openaiBase && openaiKey) {
    baseUrl = openaiBase;
    apiKey = openaiKey;
    model = process.env.SUPPORT_CHAT_MODEL || "gpt-4o-mini";
  } else {
    baseUrl = String(
      process.env.SUPPORT_CHAT_FALLBACK_BASE_URL || DEFAULT_PUBLIC_BASE_URL
    ).replace(/\/+$/, "");
    apiKey = String(process.env.SUPPORT_CHAT_FALLBACK_API_KEY || "");
    model = process.env.SUPPORT_CHAT_FALLBACK_MODEL || DEFAULT_PUBLIC_MODEL;
  }
  const endpoint = /\/chat\/completions$/i.test(baseUrl)
    ? baseUrl
    : /\/v1$/i.test(baseUrl)
      ? baseUrl + "/chat/completions"
      : baseUrl + "/v1/chat/completions";
  const upstreamHeaders = {
    "Content-Type": "application/json",
    "User-Agent": "QuickRechargeSupport/1.0"
  };
  if (apiKey) upstreamHeaders.Authorization = "Bearer " + apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: upstreamHeaders,
      body: JSON.stringify({
        model: model,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        temperature: 0.2,
        max_tokens: 320
      }),
      signal: controller.signal
    });
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || !data) {
      console.error("support_chat_upstream_error", upstream.status);
      if (upstream.status === 429 || upstream.status === 402) {
        return reply(429, { ok: false, error: "rate_limited" });
      }
      return reply(502, { ok: false, error: "assistant_unavailable" });
    }
    let content = data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : "";
    if (Array.isArray(content)) {
      content = content.map((part) => (part && part.text) || "").join("");
    }
    content = String(content || "").trim();
    if (!content) {
      return reply(502, { ok: false, error: "assistant_unavailable" });
    }
    return reply(200, { ok: true, reply: content.slice(0, 2500) });
  } catch (err) {
    console.error("support_chat_failed", err && err.name ? err.name : "error");
    return reply(502, { ok: false, error: "assistant_unavailable" });
  } finally {
    clearTimeout(timer);
  }
};
