#!/usr/bin/env python3
"""Deploy the static QuickRecharge marketing site (website/) to Netlify.

The site is deployed to the dedicated `quickrecharge-app` Netlify site only.
The licence backend (`quickrecharge-license`) and other Netlify sites are never
touched by this script. Static files come from `website/`; single-file Netlify
Functions are zipped from `website-functions/*.js` and uploaded with the same
draft deploy.

Token: read from NETLIFY_AUTH_TOKEN, or the file path in NETLIFY_TOKEN_FILE,
or the default files ~/.config/quickrecharge/netlify_token.txt then
/tmp/opencode/netlify_token.txt. The token is never printed.

Free-plan accounts can have non-draft deploy creation blocked by a credit
notice, so this script creates a draft deploy, uploads files, then publishes it
with POST /sites/{site_id}/deploys/{deploy_id}/restore (the same flow the
browser UI performs for a drag-and-drop deploy).
"""
import hashlib
import io
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

REPO = pathlib.Path(__file__).resolve().parent.parent
SITE_DIR = REPO / "website"
FUNCTION_DIR = REPO / "website-functions"
SITE_ID = os.environ.get("QUICKRECHARGE_WEBSITE_SITE_ID", "f414873d-48cf-4220-8340-80e618d40a33")
EXPECTED_SITE_NAME = "quickrecharge-app"
API = "https://api.netlify.com/api/v1"


def read_token():
    token = os.environ.get("NETLIFY_AUTH_TOKEN", "").strip()
    if token:
        return token
    candidates = []
    if os.environ.get("NETLIFY_TOKEN_FILE"):
        candidates.append(pathlib.Path(os.environ["NETLIFY_TOKEN_FILE"]))
    candidates.append(pathlib.Path.home() / ".config/quickrecharge/netlify_token.txt")
    candidates.append(pathlib.Path("/tmp/opencode/netlify_token.txt"))
    for token_file in candidates:
        if token_file.exists():
            token = token_file.read_text().strip()
            if token:
                return token
    raise SystemExit(
        "No Netlify token: set NETLIFY_AUTH_TOKEN, NETLIFY_TOKEN_FILE, or save it at "
        "~/.config/quickrecharge/netlify_token.txt"
    )


TOKEN = read_token()


def api(method, path, body=None, raw=None, headers=None):
    h = {"Authorization": "Bearer " + TOKEN, "User-Agent": "quickrecharge-website-deploy"}
    if headers:
        h.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        h.setdefault("Content-Type", "application/json")
    if raw is not None:
        data = raw
        h.setdefault("Content-Type", "application/octet-stream")
    req = urllib.request.Request(API + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body_bytes = r.read()
            if not body_bytes:
                return None
            try:
                return json.loads(body_bytes)
            except ValueError:
                return body_bytes.decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path} -> HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:800]}") from None


def collect_files():
    blobs = {}
    for p in sorted(SITE_DIR.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(SITE_DIR).as_posix()
        if rel.startswith(".") or "/." in rel:
            continue
        blobs[rel] = p.read_bytes()
    if "index.html" not in blobs:
        raise SystemExit("website/index.html is missing")
    return blobs


def collect_functions():
    """Zip each single-file Netlify Function from website-functions/."""
    zips = {}
    if not FUNCTION_DIR.exists():
        return zips
    for p in sorted(FUNCTION_DIR.glob("*.js")):
        name = p.stem
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            info = zipfile.ZipInfo(p.name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, p.read_bytes())
        zips[name] = buf.getvalue()
    return zips


def main():
    site = api("GET", "/sites/" + SITE_ID)
    if site.get("name") != EXPECTED_SITE_NAME:
        raise SystemExit(
            f"Refusing to deploy: site {SITE_ID} is named {site.get('name')!r}, expected {EXPECTED_SITE_NAME!r}"
        )
    print(f"Deploying to {site['name']} ({site['id']})", flush=True)
    ps = site.get("processing_settings") or {}
    if ps.get("ignore_html_forms"):
        api("PATCH", "/sites/" + SITE_ID, {"processing_settings": {"ignore_html_forms": False}})
        print("Enabled Netlify form detection (ignore_html_forms=false); it applies to this deploy", flush=True)

    blobs = collect_files()
    files_meta = {"/" + rel: hashlib.sha1(data).hexdigest() for rel, data in blobs.items()}
    zips = collect_functions()
    functions_meta = {name: hashlib.sha256(data).hexdigest() for name, data in zips.items()}
    print(
        f"Prepared {len(blobs)} files ({sum(len(b) for b in blobs.values())} bytes) "
        f"and {len(zips)} function(s): {', '.join(sorted(zips)) or 'none'}",
        flush=True,
    )

    body = {"files": files_meta, "draft": True}
    if functions_meta:
        body["functions"] = functions_meta
    deploy = api("POST", f"/sites/{SITE_ID}/deploys", body)
    deploy_id = deploy["id"]
    # Netlify returns `required` as SHA1 digests of blobs it does not already
    # have, and `required_functions` as SHA256 digests for function zips.
    # Upload only those; re-uploading unchanged files can fail.
    required = deploy.get("required")
    if required is None:
        required = list(files_meta.values())
    hash_to_rel = {}
    for rel, data in blobs.items():
        hash_to_rel.setdefault(hashlib.sha1(data).hexdigest(), rel)
    unknown = [h for h in required if h not in hash_to_rel]
    if unknown:
        raise SystemExit(f"Deploy requested unknown blob(s): {unknown[:3]}")
    missing = [hash_to_rel[h] for h in required]
    print(f"Draft deploy {deploy_id}: uploading {len(missing)}/{len(blobs)} files", flush=True)
    for rel in missing:
        path = urllib.parse.quote(rel, safe="/")
        api("PUT", f"/deploys/{deploy_id}/files/{path}", raw=blobs[rel])

    required_functions = deploy.get("required_functions")
    if required_functions is None:
        required_functions = list(functions_meta.values())
    function_hash_to_name = {digest: name for name, digest in functions_meta.items()}
    unknown_functions = [d for d in required_functions if d not in function_hash_to_name]
    if unknown_functions:
        raise SystemExit(f"Deploy requested unknown function(s): {unknown_functions[:3]}")
    missing_functions = [function_hash_to_name[d] for d in required_functions]
    if zips:
        print(
            f"Draft deploy {deploy_id}: uploading {len(missing_functions)}/{len(zips)} function(s)",
            flush=True,
        )
    for name in missing_functions:
        api(
            "PUT",
            f"/deploys/{deploy_id}/functions/{urllib.parse.quote(name, safe='')}?runtime=js",
            raw=zips[name],
            headers={"Content-Type": "application/zip"},
        )

    for attempt in range(90):
        d = api("GET", f"/sites/{SITE_ID}/deploys/{deploy_id}")
        state = d.get("state")
        if state == "ready":
            break
        if state == "error":
            raise SystemExit("Deploy failed: " + str(d.get("error_message"))[:500])
        time.sleep(2)
    else:
        raise SystemExit("Deploy did not reach ready in time (last state: " + str(state) + ")")
    print("Upload processed; state: ready", flush=True)

    site_now = api("GET", "/sites/" + SITE_ID)
    published = site_now.get("published_deploy") or {}
    if published.get("id") != deploy_id:
        api("POST", f"/sites/{SITE_ID}/deploys/{deploy_id}/restore")
        for _ in range(15):
            time.sleep(1)
            site_now = api("GET", "/sites/" + SITE_ID)
            if (site_now.get("published_deploy") or {}).get("id") == deploy_id:
                break
    published = site_now.get("published_deploy") or {}
    if published.get("id") != deploy_id:
        raise SystemExit("Deploy uploaded but production still points at " + str(published.get("id")))
    print("Published:", site_now.get("ssl_url") or site_now.get("url"), "| deploy:", deploy_id, flush=True)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as e:
        sys.exit(str(e))
