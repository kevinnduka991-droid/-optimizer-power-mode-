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


def fetch(base, path, method="GET", tries=3):
    last = None
    for _ in range(tries):
        req = urllib.request.Request(
            base + path,
            method=method,
            headers={"User-Agent": "quickrecharge-site-check"},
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
                'property="og:image" content="https://quickreecharge.com/assets/og.png"',
                'name="twitter:image" content="https://quickreecharge.com/assets/og.png"',
                'name="robots" content="noindex, nofollow"',
                "Launching soon on",
            ):
                check(needle in text, f"/ missing {needle}")
            check(
                "play.google.com/store" not in text,
                "/ has a Play Store link while pre-launch",
            )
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
