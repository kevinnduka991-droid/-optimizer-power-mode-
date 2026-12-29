#!/usr/bin/env python3
"""Verify the live QuickRecharge marketing site (https://quickreecharge.com).

Checks every page and asset, security headers, canonical / Open Graph URLs,
pre-launch honesty (noindex, empty Play Store URL), static asset hashes against
the local `website/` folder, and the www / HTTP redirects.

Run:  python3 tools/verify-website-live.py [--base https://quickreecharge.com]
Exit code 0 only when every check passes.
"""
import argparse
import hashlib
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
LOCAL = REPO / "website"

PAGES = [
    "/",
    "/privacy",
    "/terms",
    "/privacy.html",
    "/terms.html",
    "/styles.css",
    "/app.js",
    "/config.js",
    "/favicon.svg",
    "/robots.txt",
    "/assets/setup-screen.webp",
    "/assets/prompt-screen.webp",
    "/assets/og.png",
    "/assets/fonts/inter-latin-variable.woff2",
    "/assets/fonts/OFL.txt",
]

# Netlify's pretty-URL post-processing rewrites .html links to extensionless
# paths in served HTML, so HTML pages are checked by content, not exact bytes.
HASHED_ASSETS = [
    "/styles.css",
    "/app.js",
    "/config.js",
    "/favicon.svg",
    "/robots.txt",
    "/assets/setup-screen.webp",
    "/assets/prompt-screen.webp",
    "/assets/og.png",
    "/assets/fonts/inter-latin-variable.woff2",
    "/assets/fonts/OFL.txt",
]

SECURITY_HEADERS = [
    "Content-Security-Policy",
    "X-Frame-Options",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Strict-Transport-Security",
]

failures = []


def fetch(base, path, method="GET", tries=3, body=None, extra_headers=None):
    last = None
    for _ in range(tries):
        headers = {"User-Agent": "quickrecharge-site-check"}
        if extra_headers:
            headers.update(extra_headers)
        req = urllib.request.Request(
            base + path,
            data=body,
            method=method,
            headers=headers,
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as r:
                return r.status, dict(r.headers.items()), r.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers.items()), e.read()
        except Exception as e:  # network hiccup: retry
            last = e
            time.sleep(2)
    raise last


def check(cond, message):
    if not cond:
        failures.append(message)
    return cond


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="https://quickreecharge.com")
    parser.add_argument(
        "--check-chat",
        action="store_true",
        help="also send one real question through the live AI chat function",
    )
    args = parser.parse_args()
    base = args.base.rstrip("/")

    bodies = {}
    for path in PAGES:
        status, headers, body = fetch(base, path)
        ct = headers.get("Content-Type", "")
        print(f"{status} {len(body):7d} {ct:34s} {path}")
        bodies[path] = body
        if not check(status == 200, f"{path}: HTTP {status}"):
            continue
        if path == "/":
            for h in SECURITY_HEADERS:
                check(h in headers, f"/ missing header {h}")
            text = body.decode("utf-8", "replace")
            check(
                "quickrecharge-app.netlify.app" not in text,
                "/ still references old netlify domain",
            )
            for needle in (
                'rel="canonical" href="https://quickreecharge.com/"',
                'property="og:url" content="https://quickreecharge.com/"',
                'property="og:image" content="https://quickreecharge.com/assets/og.png?v=20261229"',
                'name="twitter:image" content="https://quickreecharge.com/assets/og.png?v=20261229"',
                'name="robots" content="noindex, nofollow"',
                "Launching soon on",
                "Make your battery",
                "last longer",
                "14.9%",
                "not 10 extra hours",
                "data-support-open",
                'quickreecharge-support',
                "Android phones 8.0+",
            ):
                check(needle in text, f"/ missing {needle}")
            check(
                "10 hours longer" not in text,
                "/ still makes an unqualified '10 hours longer' claim",
            )
            check(
                "play.google.com/store" not in text,
                "/ has a Play Store link while pre-launch",
            )
            check(
                'alt="QuickRecharge Setup screen on an Android phone showing 30% battery' in text,
                "/ hero image alt does not mention the generic 30% battery phone",
            )
            csp = headers.get("Content-Security-Policy", "")
            check("connect-src 'self'" in csp, "/ CSP must allow same-origin chat/fetch")
            check("form-action 'self'" in csp, "/ CSP must allow same-origin support form")
            check("default-src 'none'" in csp, "/ CSP lost its default-src 'none'")
        if path in ("/privacy.html", "/terms.html"):
            text = body.decode("utf-8", "replace")
            check(
                "quickrecharge-app.netlify.app" not in text,
                f"{path} still references old netlify domain",
            )
            check(
                f'rel="canonical" href="https://quickreecharge.com{path}"' in text,
                f"{path} canonical wrong",
            )
            check(
                "data-support-open" in text,
                f"{path} is missing the customer-service trigger",
            )
            check(
                "A support contact will be published with the Google Play listing" not in text,
                f"{path} still has stale placeholder contact copy",
            )
            if path == "/privacy.html":
                check(
                    "Website customer service" in text
                    and "Kilo AI Gateway" in text
                    and "Upstage" in text
                    and "Netlify's AI Gateway" in text
                    and "Netlify Forms" in text,
                    "/privacy.html is missing website support disclosures",
                )
            if path == "/terms.html":
                check(
                    "Message a human" in text,
                    "/terms.html is missing customer-service contact copy",
                )
                check(
                    "14.9%" in text and "not 10 extra hours" in text,
                    "/terms.html is missing the measured-result limits",
                )
        if path in HASHED_ASSETS:
            local = LOCAL / path.lstrip("/")
            check(local.exists(), f"{path}: missing local file {local}")
            if local.exists():
                check(
                    hashlib.sha256(local.read_bytes()).hexdigest()
                    == hashlib.sha256(body).hexdigest(),
                    f"{path}: live body differs from local file",
                )

    # Extensionless rewrites must serve the same bytes as the .html pages.
    for pretty, real in (("/privacy", "/privacy.html"), ("/terms", "/terms.html")):
        if pretty in bodies and real in bodies:
            check(bodies[pretty] == bodies[real], f"{pretty} differs from {real}")

    # Pre-launch config: no Play Store URL or support email yet.
    cfg = bodies.get("/config.js", b"").decode("utf-8", "replace")
    check('playStoreUrl: ""' in cfg, "/config.js playStoreUrl must stay empty pre-launch")
    check('supportEmail: ""' in cfg, "/config.js supportEmail must stay empty pre-launch")
    robots = bodies.get("/robots.txt", b"").decode("utf-8", "replace")
    check("Disallow: /" in robots, "/robots.txt must disallow crawling pre-launch")

    # Customer-service API route (Netlify Function via _redirects). A malformed
    # chat request must fail validation before any AI credits are spent.
    status, headers, body = fetch(
        base,
        "/api/support-chat",
        method="POST",
        body=b"{}",
        extra_headers={"Content-Type": "application/json"},
    )
    print(f"{status} {len(body):7d} {headers.get('Content-Type', ''):34s} POST /api/support-chat (validation)")
    check(status == 400, f"/api/support-chat validation returned HTTP {status}")
    try:
        payload = json.loads(body.decode("utf-8", "replace"))
    except ValueError:
        payload = {}
    check(
        payload == {"ok": False, "error": "empty_message"},
        f"/api/support-chat validation payload unexpected: {payload!r}",
    )
    check(
        "no-store" in headers.get("Cache-Control", ""),
        "/api/support-chat must send Cache-Control: no-store",
    )
    status_get, _, _ = fetch(base, "/api/support-chat", method="GET")
    check(status_get == 405, f"GET /api/support-chat should be 405, got {status_get}")

    if args.check_chat:
        question = {"messages": [{"role": "user", "content": "How does Power Mode work?"}]}
        status, headers, body = fetch(
            base,
            "/api/support-chat",
            method="POST",
            body=json.dumps(question).encode(),
            extra_headers={"Content-Type": "application/json"},
        )
        try:
            payload = json.loads(body.decode("utf-8", "replace"))
        except ValueError:
            payload = {}
        reply = payload.get("reply") if isinstance(payload, dict) else None
        print(f"live AI chat: HTTP {status}, reply chars: {len(reply) if isinstance(reply, str) else 0}")
        check(status == 200 and payload.get("ok") is True, f"live AI chat failed: HTTP {status} {payload!r}")
        check(isinstance(reply, str) and len(reply.strip()) > 20, "live AI chat returned an empty/short reply")

    # Redirects: www -> apex, HTTP -> HTTPS.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None

    opener = urllib.request.build_opener(NoRedirect)
    redirects = [
        ("https://www.quickreecharge.com/", "https://quickreecharge.com/"),
        (
            "https://www.quickreecharge.com/privacy.html",
            "https://quickreecharge.com/privacy.html",
        ),
        ("http://quickreecharge.com/", "https://quickreecharge.com/"),
        ("http://www.quickreecharge.com/", "https://www.quickreecharge.com/"),
    ]
    for url, want in redirects:
        req = urllib.request.Request(
            url, method="HEAD", headers={"User-Agent": "quickrecharge-site-check"}
        )
        try:
            r = opener.open(req, timeout=30)
            code, loc = r.status, r.headers.get("Location")
        except urllib.error.HTTPError as e:
            code, loc = e.code, e.headers.get("Location")
        print(f"redirect {url} -> {code} {loc}")
        check(
            code in (301, 302, 308) and loc == want,
            f"{url}: expected redirect to {want}, got {code} {loc}",
        )

    print()
    if failures:
        print("FAILURES:")
        for f in failures:
            print(" -", f)
        return 1
    print("ALL LIVE CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
