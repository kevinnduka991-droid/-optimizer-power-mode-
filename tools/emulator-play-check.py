#!/usr/bin/env python3
"""Drive QuickRecharge on a CI emulator: automatic 30% start, restore, and the release app's UI.

Usage: emulator-play-check.py <standaloneTest.apk> <release.apk> <screenshot-dir>
Only for emulators: it changes the battery level.
"""
import base64
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PKG = "com.quickrecharge.app"
MAIN = PKG + "/com.optimizer.MainActivity"
test_apk, release_apk, shots = sys.argv[1:4]
os.makedirs(shots, exist_ok=True)
failures = []
last_dump = ""


def adb(*args):
    return subprocess.run(["adb", *args], capture_output=True, text=True, timeout=120).stdout.replace("\r", "")


def sh(command):
    return adb("shell", command).strip()


def shot(name):
    wake()
    data = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
    with open(f"{shots}/{name}.png", "wb") as f:
        f.write(data)


def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what, flush=True)
    if not ok:
        failures.append(what)
        shot(f"fail-{len(failures)}")
        print("     uiautomator:", last_dump, "|", re.findall(r"mWakefulness=\w+", sh("dumpsys power")), flush=True)
    return ok


def wait(test, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        if test():
            return True
        time.sleep(1)
    return False


def wake():
    """Power Mode shortens the screen timeout, so a slow step can find the screen asleep."""
    if "mWakefulness=Awake" not in sh("dumpsys power"):
        print("     screen was asleep: waking it", flush=True)
        sh("input keyevent WAKEUP; wm dismiss-keyguard")
        time.sleep(1)


def nodes():
    """(text, left, top, right, bottom) for every labelled node on screen."""
    global last_dump
    wake()
    last_dump = sh("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml 2>&1")
    try:
        root = ET.fromstring(sh("cat /sdcard/ui.xml"))
    except ET.ParseError:
        return []
    found = []
    for n in root.iter("node"):
        label = (n.get("text") or n.get("content-desc") or "").strip()
        if label:
            found.append((label, *map(int, re.findall(r"\d+", n.get("bounds")))))
    return found


def on_screen(text):
    return any(text.lower() in n[0].lower() for n in nodes())


def session_open():
    """The session screen can open scrolled down, with its title out of view."""
    labels = {n[0].lower() for n in nodes()}
    return bool(labels & {"session running", "session clock"})


def tap(text, scrolls=8):
    """Scroll down until a button with exactly this label is visible, then tap it."""
    width, height = map(int, re.findall(r"(\d+)x(\d+)", sh("wm size"))[-1])
    for _ in range(scrolls):
        for label, left, top, right, bottom in nodes():
            if label.lower() == text.lower() and bottom < height * 0.93:
                sh(f"input tap {(left + right) // 2} {(top + bottom) // 2}")
                return True
        sh(f"input swipe {width // 2} {int(height * .7)} {width // 2} {int(height * .35)} 400")
        time.sleep(1)
    return False


def scroll_to(text, scrolls=10):
    width, height = map(int, re.findall(r"(\d+)x(\d+)", sh("wm size"))[-1])
    for _ in range(scrolls):
        if on_screen(text):
            return True
        sh(f"input swipe {width // 2} {int(height * .7)} {width // 2} {int(height * .4)} 400")
        time.sleep(1)
    return False


def display_settings():
    return tuple(sh("settings get system " + k) for k in ("screen_brightness_mode", "screen_brightness", "screen_off_timeout"))


def install(apk):
    adb("uninstall", PKG)
    check("Success" in adb("install", "--no-streaming", "-r", apk), "install " + os.path.basename(apk))
    if int(sh("getprop ro.build.version.sdk")) >= 33:
        sh(f"pm grant {PKG} android.permission.POST_NOTIFICATIONS")
    sh(f"appops set {PKG} WRITE_SETTINGS allow")
    sh(f"dumpsys deviceidle whitelist +{PKG}")


def launch():
    sh(f"am start -W -n {MAIN}")
    return wait(lambda: on_screen("QuickRecharge"), 60)


def set_battery(level):
    """Use the emulator's own battery: the app ignores `dumpsys battery set` on purpose."""
    adb("emu", "power", "ac", "off")
    adb("emu", "power", "status", "discharging")
    adb("emu", "power", "capacity", str(level))
    check(wait(lambda: f"level: {level}\n" in sh("dumpsys battery") + "\n"), f"emulator battery reads {level}%")


def foreground():
    lines = re.findall(r".*(?:topResumedActivity|mResumedActivity|mFocusedActivity).*", sh("dumpsys activity activities"))
    return " ".join(lines)


def explain_ad_reply(log):
    """Print what Google answered to the ad request and to the app settings lookup."""
    names = {}
    for text in re.findall(r"GMA Debug CONTENT (\{.*)", log):
        try:
            event = json.loads(text)
        except ValueError:
            continue
        key = event["components"][0]
        params = event.get("params", {})
        first = params.get("firstline", {})
        if "uri" in first:
            for part in ("/mads/gma", "/getconfig/pubsetting"):
                if part in first["uri"]:
                    names[key] = part
        if key not in names:
            continue
        if "code" in first:
            headers = {h["name"]: h["value"] for h in params.get("headers", []) if re.search("afma|error|message|reason|status", h["name"], re.I)}
            print(names[key], "code", first["code"], json.dumps(headers)[:1500])
        if "body" in params:
            try:
                print(names[key], "body", base64.b64decode(params["body"] + "==").decode("utf-8", "replace")[:1200])
            except ValueError:
                print(names[key], "body", params["body"][:600])
    for line in log.splitlines():
        if re.search(r"GoogleMobileAds\b", line) and re.search("error|fail|not approved|invalid|403", line, re.I):
            print(line[:500])


def service_running():
    return "PowerService" in sh(f"dumpsys activity services {PKG}")


sh("settings put system screen_brightness_mode 0")
sh("settings put system screen_brightness 200")
sh("settings put system screen_off_timeout 600000")
set_battery(31)
before = display_settings()
adb("logcat", "-c")

print("== test build: automatic start at 30% ==")
install(test_apk)
check(launch(), "test build shows its UI")
check(wait(service_running), "watcher service is running")
time.sleep(5)
check(display_settings() == before, "nothing changes at 31%")
sh("input keyevent HOME")
time.sleep(2)
set_battery(30)
check(wait(lambda: display_settings() != before, 90), "Power Mode starts at 30% and lowers display settings")
print("before", before, "during", display_settings())
time.sleep(12)
check(foreground() and PKG not in foreground(), "the app does not open itself at 30%")
started = time.time()
shot("1-auto-started-at-30")
print(f"     home screen shot took {time.time() - started:.0f}s; app CPU ticks (utime stime):", sh(f"cut -d' ' -f14,15 /proc/$(pidof {PKG})/stat"), flush=True)
print(sh("top -n 1 | head -14"), flush=True)
# The 30s timeout is proven above. Lengthen it so a slow emulator can't fall asleep mid-check.
sh("settings put system screen_off_timeout 600000; input keyevent WAKEUP")

print("== test build: ad after the session summary ==")
check(launch() and wait(lambda: session_open(), 20), "session screen shows the automatic session")
check("MainActivity" in foreground(), "opening the app shows no ad")
check(tap("End Power Mode", 12), "tap End Power Mode")
check(wait(lambda: on_screen("Session complete"), 20), "session summary opens")
time.sleep(15)
check("MainActivity" in foreground(), "no ad covers the summary")
check(tap("Done"), "tap Done")
print("sponsor log:", [l[-160:] for l in adb("logcat", "-d").splitlines() if "sponsor ad" in l], flush=True)
time.sleep(2)
if on_screen("Sponsored"):
    # A row is live in the sponsor_ads table, so it takes the slot instead of AdMob.
    print("SPONSOR AD SHOWN", flush=True)
    check("MainActivity" in foreground(), "no Google ad on top of the sponsor ad")
    shot("1b-sponsor-ad")
    check(tap("Close ad"), "close the sponsor ad")
    check(wait(lambda: not on_screen("Sponsored"), 10), "the sponsor ad closes")
else:
    check(wait(lambda: PKG in foreground() and "MainActivity" not in foreground(), 10), "the test ad shows after Done")
    print("foreground:", foreground().strip())
    time.sleep(3)
    shot("1b-ad-after-summary")
check(wait(lambda: display_settings() == before), "ending the session restores display settings")

print("== test build: a buyer sees no ads ==")
# Give this install a stored purchase, as Google Play would, then repeat the same steps.
adb("root")
adb("wait-for-device")
sh(f"am force-stop {PKG}")
prefs = f"/data/data/{PKG}/shared_prefs/optimizer_state.xml"
xml = sh(f"cat {prefs}")
check("</map>" in xml, "app settings can be read")
xml = xml.replace("</map>", '<string name="license_entitlement">play:emulator-test</string></map>')
local = os.path.join(shots, "prefs.xml")
with open(local, "w") as f:
    f.write(xml)
adb("push", local, "/data/local/tmp/prefs.xml")
sh(f"cat /data/local/tmp/prefs.xml > {prefs}")
os.remove(local)
check(launch() and tap("Start Power Mode now"), "buyer starts a session")
check(wait(lambda: session_open(), 20), "buyer's session opens")
check(tap("End Power Mode", 12) and wait(lambda: on_screen("Session complete"), 20), "buyer's session ends")
time.sleep(15)
check(tap("Done"), "buyer taps Done")
time.sleep(5)
check("MainActivity" in foreground() and not on_screen("Sponsored"), "no ad of either kind for a buyer")
check("play:emulator-test" in sh(f"cat {prefs}"), "the purchase is kept when Google Play can't be reached")

print("== release build: first run and manual start ==")
set_battery(60)
install(release_apk)
check(launch(), "release build shows its UI")
time.sleep(2)
shot("2-release-first-run")
# These emulators have no Play Store, so the purchase screen must say so and stay usable.
check(scroll_to("Advertise with us"), "home screen offers advertising")
shot("2a-release-advertise")
check(tap("Trial & licence →", 12), "open the purchase screen")
check(scroll_to("Google Play is not available"), "purchase screen handles a missing Play Store")
shot("2b-release-purchase")
sh(f"am force-stop {PKG}")
check(launch(), "release build reopens after the purchase screen")
check(tap("Start Power Mode now"), "tap Start Power Mode now")
check(wait(lambda: session_open(), 20), "session screen opens")
check(display_settings() != before, "manual start lowers display settings")
shot("3-release-session")
check(on_screen("started at 60%"), "session shows the real battery level")
adb("shell", "input", "keyevent", "BACK")
time.sleep(2)
check(bool(sh("pidof " + PKG)) and service_running(), "session survives the back button")
check(launch() and wait(lambda: session_open(), 20), "session is still shown after reopening")
sh(f"am force-stop {PKG}")
check(launch(), "release build reopens after being killed")
shot("4-release-reopened")

# Information only: fill depends on the AdMob account. The ads SDK treats emulators as
# test devices, so this never counts as live traffic.
print("== release build: is the real ad unit accepted? ==")
if session_open() and tap("End Power Mode", 12) and wait(lambda: on_screen("Session complete"), 20):
    time.sleep(20)
    tap("Done")
    time.sleep(4)
    print("release ad shown:", PKG in foreground() and "MainActivity" not in foreground())
    shot("5-release-ad")
    explain_ad_reply(adb("logcat", "-d"))

crashes = sh("logcat -d -b crash")
check(PKG not in crashes, "no crashes in the crash log")
if PKG in crashes:
    print(crashes[-6000:])
if failures:
    print("-- last screen:", [n[0] for n in nodes()][:60])
    print(adb("logcat", "-d", "-t", "400", "*:E")[-8000:])
print("FAILED: " + "; ".join(failures) if failures else "PLAY EMULATOR CHECK OK")
sys.exit(bool(failures))
