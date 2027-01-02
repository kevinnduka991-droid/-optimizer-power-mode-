(function () {
  "use strict";

  var cfg = window.QUICKRECHARGE_CONFIG || {};
  var doc = document;

  /* Sticky header state */
  var header = doc.getElementById("site-header");
  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Mobile navigation */
  var toggle = doc.getElementById("nav-toggle");
  var nav = doc.getElementById("site-nav");
  if (toggle && nav) {
    function closeNav() {
      nav.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
    }
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeNav);
    });
    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeNav();
    });
  }

  /* Play Store call-to-action.
     With no configured URL the static HTML keeps the honest pre-launch pill.
     Once a real Play listing URL is set in config.js, every [data-play-cta]
     becomes a real link and the MobileApplication JSON-LD is added. */
  var playUrl = typeof cfg.playStoreUrl === "string" ? cfg.playStoreUrl.trim() : "";
  if (/^https:\/\/play\.google\.com\//.test(playUrl)) {
    var playIcon =
      '<span class="store-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5.5v13l11-6.5-11-6.5Z"/></svg></span>';
    doc.querySelectorAll("[data-play-cta]").forEach(function (el) {
      var link = doc.createElement("a");
      link.className = el.className + " store-live";
      link.href = playUrl;
      link.target = "_blank";
      link.rel = "noopener";
      link.setAttribute("data-play-cta", "");
      link.innerHTML =
        playIcon +
        '<span class="store-text"><small>Get it on</small><strong>Google Play</strong></span>';
      el.replaceWith(link);
    });

    var jsonLd = {
      "@context": "https://schema.org",
      "@type": "MobileApplication",
      name: cfg.appName || "QuickRecharge",
      operatingSystem: "Android 8.0+",
      applicationCategory: "UtilitiesApplication",
      installUrl: playUrl,
      description:
        "Power Mode makes your Android battery last longer. Safe mode needs no accessibility; optional strict blocking prompts for apps unused for 30 minutes."
    };
    var script = doc.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    doc.head.appendChild(script);
  }

  /* Customer service chat + human contact form.
     Available on every page: a floating launcher opens an AI assistant panel
     (same-origin /api/support-chat Netlify Function, using the AI Gateway when
     configured or its keyless public AI fallback) with a built-in fallback for
     common questions, plus a Netlify Forms contact form so visitors can leave
     a message for the team when no human is online. */
  (function initSupportWidget() {
    if (doc.getElementById("cs-root")) return;
    if (!doc.body) return;

    var root = doc.createElement("div");
    root.id = "cs-root";
    root.className = "cs-root";
    root.innerHTML =
      '<section class="cs-panel" id="cs-panel" role="dialog" aria-modal="false" aria-labelledby="cs-title" hidden>' +
        '<header class="cs-head">' +
          '<div class="cs-head-id">' +
            '<span class="cs-avatar" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M4 14a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2Z"/><path d="M20 14a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z"/><path d="M17 18.5a4 4 0 0 1-4 2h-1"/></svg>' +
            '</span>' +
            '<div>' +
              '<h2 class="cs-title" id="cs-title">Customer service</h2>' +
              '<p class="cs-status"><span class="cs-online-dot" aria-hidden="true"></span><span id="cs-subtitle">AI assistant · online 24/7</span></p>' +
            '</div>' +
          '</div>' +
          '<button class="cs-close" type="button" id="cs-close" aria-label="Close customer service">' +
            '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>' +
          '</button>' +
        '</header>' +
        '<div class="cs-view" id="cs-chat-view">' +
          '<div class="cs-messages" id="cs-messages" role="log" aria-live="polite" aria-relevant="additions"></div>' +
          '<div class="cs-quick" id="cs-quick" aria-label="Suggested questions">' +
            '<button type="button" data-cs-ask="How does Power Mode work?">How it works</button>' +
            '<button type="button" data-cs-ask="Which Android phones are supported?">Supported phones</button>' +
            '<button type="button" data-cs-ask="How much will it cost and when can I download it?">Price &amp; launch</button>' +
            '<button type="button" data-cs-ask="Does it really last 10 hours?">10-hour target</button>' +
            '<button type="button" class="cs-chip-human" data-cs-human>Message a human</button>' +
          '</div>' +
          '<form class="cs-compose" id="cs-chat-form" autocomplete="off">' +
            '<label class="cs-sr" for="cs-input">Type your question</label>' +
            '<textarea class="cs-input" id="cs-input" rows="1" maxlength="1000" placeholder="Ask about QuickRecharge…" required></textarea>' +
            '<button class="cs-send" id="cs-send" type="submit" aria-label="Send message">' +
              '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>' +
            '</button>' +
          '</form>' +
          '<p class="cs-disclaimer">AI assistant — answers come from QuickRecharge info. Please don\'t share personal details. <button type="button" class="cs-inline-btn" data-cs-human>Talk to a human</button></p>' +
        '</div>' +
        '<div class="cs-view" id="cs-human-view" hidden>' +
          '<div class="cs-human-scroll">' +
            '<div class="cs-human-top">' +
              '<button type="button" class="cs-back" data-cs-back>← Back to chat</button>' +
              '<h3>Message our team</h3>' +
              '<p>Our AI assistant answers instantly 24/7. Want a person? Leave a message and we\'ll reply by email.</p>' +
            '</div>' +
            '<form class="cs-human-form" id="cs-human-form" name="quickreecharge-support" method="POST" action="/" netlify-honeypot="bot-field">' +
              '<input type="hidden" name="form-name" value="quickreecharge-support">' +
              '<p class="cs-hp" aria-hidden="true"><label>Leave this field empty <input type="text" name="bot-field" tabindex="-1" autocomplete="off"></label></p>' +
              '<label class="cs-field"><span>Your name <small>(optional)</small></span><input type="text" name="name" maxlength="100" autocomplete="name"></label>' +
              '<label class="cs-field"><span>Email address</span><input type="email" name="email" maxlength="200" autocomplete="email" required></label>' +
              '<label class="cs-field"><span>Message</span><textarea name="message" rows="4" maxlength="2000" placeholder="How can we help with QuickRecharge?" required></textarea></label>' +
              '<p class="cs-privacy">We use your email only to reply to this message. See the <a href="/privacy.html" target="_blank" rel="noopener">privacy policy</a>.</p>' +
              '<p class="cs-form-error" id="cs-form-error" role="alert" hidden></p>' +
              '<button class="cs-submit" id="cs-submit" type="submit">Send message</button>' +
            '</form>' +
            '<div class="cs-human-success" id="cs-human-success" hidden>' +
              '<span class="cs-success-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>' +
              '<h3>Message sent</h3>' +
              '<p>Thanks — our team will reply by email. You can keep asking the AI assistant in the meantime.</p>' +
              '<button type="button" class="cs-submit" data-cs-back>Back to chat</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<button class="cs-launcher" id="cs-launcher" type="button" aria-expanded="false" aria-controls="cs-panel" aria-label="Open customer service chat">' +
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M4 14a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2Z"/><path d="M20 14a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z"/><path d="M17 18.5a4 4 0 0 1-4 2h-1"/></svg>' +
        '<span class="cs-launcher-label">Customer service</span>' +
      '</button>';
    doc.body.appendChild(root);

    var panel = doc.getElementById("cs-panel");
    var launcher = doc.getElementById("cs-launcher");
    var closeBtn = doc.getElementById("cs-close");
    var chatView = doc.getElementById("cs-chat-view");
    var humanView = doc.getElementById("cs-human-view");
    var messagesEl = doc.getElementById("cs-messages");
    var quickEl = doc.getElementById("cs-quick");
    var chatForm = doc.getElementById("cs-chat-form");
    var input = doc.getElementById("cs-input");
    var sendBtn = doc.getElementById("cs-send");
    var humanForm = doc.getElementById("cs-human-form");
    var humanSuccess = doc.getElementById("cs-human-success");
    var formError = doc.getElementById("cs-form-error");
    var submitBtn = doc.getElementById("cs-submit");
    var subtitle = doc.getElementById("cs-subtitle");
    var lastFocus = null;
    var busy = false;
    var history = [];
    var greeted = false;

    function makeMessage(role, text) {
      var row = doc.createElement("div");
      row.className = "cs-msg " + (role === "user" ? "cs-msg-user" : "cs-msg-bot");
      if (role !== "user") {
        var dot = doc.createElement("span");
        dot.className = "cs-msg-mark";
        dot.setAttribute("aria-hidden", "true");
        row.appendChild(dot);
      }
      var bubble = doc.createElement("span");
      bubble.className = "cs-bubble";
      bubble.textContent = text;
      row.appendChild(bubble);
      messagesEl.appendChild(row);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return row;
    }

    function showTyping() {
      var row = doc.createElement("div");
      row.className = "cs-msg cs-msg-bot cs-typing";
      row.id = "cs-typing";
      row.innerHTML =
        '<span class="cs-msg-mark" aria-hidden="true"></span>' +
        '<span class="cs-bubble" aria-label="Assistant is typing"><i></i><i></i><i></i></span>';
      messagesEl.appendChild(row);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return row;
    }

    function localAnswer(question) {
      var q = question.toLowerCase();
      if (/(advertis(e|ing)\b(?! id)|sponsor|ad space|promote my)/.test(q)) {
        return "Yes, you can advertise in QuickRecharge. Ads show full screen after a user ends a session and are marked Sponsored. Email kuickcharge@gmail.com with your business name and what you want to promote.";
      }
      if (/(iphone|ios|apple|app store)/.test(q)) {
        return "No — QuickRecharge is Android only. iOS does not let one app detect or interrupt another app's launch, which is what the 30-minute window and unused-app prompt rely on.";
      }
      if (/(price|cost|pay|subscription|buy|purchase|free)/.test(q)) {
        return "QuickRecharge is planned with a 30-day free trial, then a one-time purchase. There is no subscription and no account. Ads can show during the free trial and stop once you buy. The price will be shown on Google Play when the listing launches; nothing is on sale on this website today.";
      }
      if (/(download|release|google play|launch|when can i|available)/.test(q)) {
        return "The Google Play listing is not live yet. It will be linked here as soon as the release build passes the launch checklist, including a connected payment provider and a tested release build.";
      }
      if (/(10 hour|ten hour|10 hours|guarantee|last longer|runtime)/.test(q)) {
        return "Ten hours is the design target, not a guarantee. Battery life varies by phone, signal, brightness and how you use it, and a full matched 10-hour A/B drain test is still in progress — measured results will be published with their method when ready.";
      }
      if (/(phone|device|android|samsung|xiaomi|redmi|tecno|infinix|itel|oppo|vivo|huawei|honor|supported)/.test(q)) {
        return "QuickRecharge is built for Android phones running Android 8.0 or newer, across all major brands, with built-in Keep it alive guides for Samsung, Xiaomi, Redmi, POCO, Tecno, Infinix, Itel, Oppo, Realme, OnePlus, Vivo, iQOO, Huawei, Honor and stock Android. Our own end-to-end testing so far is on Itel A673L / Android 15.";
      }
      if (/(accessib|strict|prompt|allow|keep optimised|block)/.test(q)) {
        return "Safe mode is the default and needs no accessibility service. Optional strict app blocking is off by default behind a warning and needs Android accessibility; apps opened in the last 30 minutes open freely, others ask Allow for 30 min or Keep optimised, and prompts can be paused for 30 minutes anytime. Calls, messages, keyboard, Settings, the home screen and system dialogs always stay usable.";
      }
      if (/(30%|30 percent|auto.?start|automatic)/.test(q)) {
        return "Power Mode starts itself when the battery reaches exactly 30% while unplugged. It never starts above 30%, waits while charging, and a manual End at or below 30% pauses auto-start until the phone charges above 30%. You can also start it manually anytime.";
      }
      if (/(privacy|data|track|store|upload|sync|delete)/.test(q)) {
        return "QuickRecharge stores and uploads counts and event names only — never app names, screen content, keystrokes or locations. During the free trial, Google's ad service may use your advertising ID to show ads. The recent-use list stays on the phone, cloud sync is optional, crash reports are opt-in, and Delete my data clears local data. The website has no analytics or ads.";
      }
      if (/(battery saver|oem|background|kill|watcher)/.test(q)) {
        return "Android does not let a normal app toggle system Battery Saver; QuickRecharge shows its state and opens the settings screen for you. Some makers add aggressive battery managers, so the app includes per-brand Keep it alive guides and a watcher health check.";
      }
      return "";
    }

    function setBusy(value) {
      busy = value;
      sendBtn.disabled = value;
      input.disabled = value;
    }

    function sendToAssistant(text) {
      var question = text.trim().slice(0, 1000);
      if (!question || busy) return;
      addMessage("user", question);
      input.value = "";
      history.push({ role: "user", content: question });
      if (history.length > 10) history = history.slice(-10);
      setBusy(true);
      var typing = showTyping();

      var controller = window.AbortController ? new AbortController() : null;
      var timeoutId = controller ? window.setTimeout(function () { controller.abort(); }, 24000) : null;

      fetch("/api/support-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: controller ? controller.signal : undefined
      })
        .then(function (response) {
          return response.json().catch(function () { return {}; }).then(function (data) {
            return { ok: response.ok, status: response.status, data: data };
          });
        })
        .then(function (result) {
          if (typing.parentNode) typing.parentNode.removeChild(typing);
          if (result.ok && result.data && result.data.ok && result.data.reply) {
            addMessage("assistant", result.data.reply);
            return;
          }
          if (result.status === 429) {
            addMessage("assistant", "I'm getting a lot of questions right now. Please try again in a few minutes, or tap 'Message a human' to leave a note for our team.");
            return;
          }
          var fallback = localAnswer(question);
          if (fallback) {
            addMessage("assistant", fallback);
          } else {
            addMessage("assistant", "I couldn't reach the live assistant just now. Tap 'Message a human' to leave a note for our team, or try again in a moment.");
          }
        })
        .catch(function () {
          if (typing.parentNode) typing.parentNode.removeChild(typing);
          var fallback = localAnswer(question);
          if (fallback) {
            addMessage("assistant", fallback);
          } else {
            addMessage("assistant", "I couldn't reach the live assistant just now. Tap 'Message a human' to leave a note for our team, or try again in a moment.");
          }
        })
        .then(function () {
          if (timeoutId) window.clearTimeout(timeoutId);
          setBusy(false);
          if (!panel.hidden) input.focus();
        });
    }

    function addMessage(role, text) {
      makeMessage(role, text);
      if (role !== "user") {
        history.push({ role: "assistant", content: text });
        if (history.length > 10) history = history.slice(-10);
      }
    }

    function showChatView() {
      chatView.hidden = false;
      humanView.hidden = true;
      subtitle.textContent = "AI assistant · online 24/7";
      humanForm.hidden = false;
      humanSuccess.hidden = true;
      formError.hidden = true;
      formError.textContent = "";
      submitBtn.disabled = false;
      submitBtn.textContent = "Send message";
      if (!panel.hidden) input.focus();
    }

    function showHumanView() {
      chatView.hidden = true;
      humanView.hidden = false;
      subtitle.textContent = "Message our team · reply by email";
      formError.hidden = true;
      formError.textContent = "";
      humanForm.hidden = false;
      humanSuccess.hidden = true;
      submitBtn.disabled = false;
      submitBtn.textContent = "Send message";
      var firstField = humanForm.querySelector('input[name="name"]');
      if (firstField) firstField.focus();
    }

    function openPanel() {
      lastFocus = doc.activeElement;
      panel.hidden = false;
      launcher.setAttribute("aria-expanded", "true");
      root.classList.add("is-open");
      if (!greeted) {
        greeted = true;
        makeMessage("bot", "Hi! I'm the QuickRecharge assistant. Ask me anything about Power Mode, supported Android phones, privacy, pricing or launch — or tap 'Message a human' to contact our team.");
      }
      if (!humanView.hidden) {
        var nextFocus = humanForm.hidden
          ? humanSuccess.querySelector("[data-cs-back]")
          : humanForm.querySelector('input[name="name"]');
        if (nextFocus) nextFocus.focus();
      } else {
        input.focus();
      }
    }

    function closePanel() {
      panel.hidden = true;
      launcher.setAttribute("aria-expanded", "false");
      root.classList.remove("is-open");
      if (lastFocus && lastFocus !== doc.body && lastFocus.focus) {
        lastFocus.focus();
      } else {
        launcher.focus();
      }
    }

    launcher.addEventListener("click", function () {
      if (panel.hidden) openPanel(); else closePanel();
    });
    closeBtn.addEventListener("click", closePanel);
    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !panel.hidden) closePanel();
    });
    doc.addEventListener("click", function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      var trigger = target.closest("[data-support-open]");
      if (trigger) {
        event.preventDefault();
        openPanel();
      }
    });

    chatForm.addEventListener("submit", function (event) {
      event.preventDefault();
      sendToAssistant(input.value);
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (chatForm.requestSubmit) chatForm.requestSubmit(); else chatForm.dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
    quickEl.addEventListener("click", function (event) {
      var btn = event.target && event.target.closest ? event.target.closest("button") : null;
      if (!btn) return;
      if (btn.hasAttribute("data-cs-human")) {
        showHumanView();
        return;
      }
      var q = btn.getAttribute("data-cs-ask");
      if (q) sendToAssistant(q);
    });
    panel.addEventListener("click", function (event) {
      var humanBtn = event.target && event.target.closest ? event.target.closest("[data-cs-human]") : null;
      if (humanBtn) {
        showHumanView();
        return;
      }
      var backBtn = event.target && event.target.closest ? event.target.closest("[data-cs-back]") : null;
      if (backBtn) {
        event.preventDefault();
        showChatView();
      }
    });

    humanForm.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!humanForm.reportValidity()) return;
      var botField = humanForm.elements["bot-field"];
      if (botField && botField.value) {
        humanForm.hidden = true;
        humanSuccess.hidden = false;
        return;
      }
      formError.hidden = true;
      formError.textContent = "";
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending…";
      var body = new URLSearchParams();
      body.set("form-name", "quickreecharge-support");
      body.set("name", humanForm.elements["name"].value.trim());
      body.set("email", humanForm.elements["email"].value.trim());
      body.set("message", humanForm.elements["message"].value.trim());
      body.set("bot-field", "");
      fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString()
      })
        .then(function (response) {
          if (!response.ok) throw new Error("submit failed");
          humanForm.reset();
          humanForm.hidden = true;
          humanSuccess.hidden = false;
          var backToChat = humanSuccess.querySelector("[data-cs-back]");
          if (backToChat) backToChat.focus();
        })
        .catch(function () {
          formError.textContent = "Sorry, that couldn't be sent just now. Please try again.";
          formError.hidden = false;
          submitBtn.disabled = false;
          submitBtn.textContent = "Send message";
        });
    });
  })();

  /* Current year in footer */
  var yearEl = doc.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* Reveal on scroll (content is visible without JS / with reduced motion) */
  var reveals = doc.querySelectorAll(".reveal");
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !reduceMotion && reveals.length) {
    try {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
      );
      reveals.forEach(function (el) {
        observer.observe(el);
      });
      /* Only hide content once the observer is live, so an earlier script
         error or a missing observer can never leave sections invisible. */
      doc.documentElement.classList.add("js");
    } catch (err) {
      reveals.forEach(function (el) {
        el.classList.add("is-visible");
      });
    }
  } else {
    reveals.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }
})();
