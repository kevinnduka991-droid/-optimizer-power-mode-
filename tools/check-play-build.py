#!/usr/bin/env python3
"""Check a release APK and bundle against Google Play's technical requirements."""
import os
import struct
import subprocess
import sys
import zipfile

PAGE = 0x4000
apk, aab = sys.argv[1:3]
tools = os.path.join(os.environ["ANDROID_HOME"], "build-tools", "36.0.0")
failures = []


def min_load_alignment(data):
    """Smallest PT_LOAD alignment of a 64-bit little-endian ELF file."""
    offset, = struct.unpack_from("<Q", data, 32)
    size, count = struct.unpack_from("<HH", data, 54)
    return min(
        struct.unpack_from("<Q", data, offset + i * size + 48)[0]
        for i in range(count)
        if struct.unpack_from("<I", data, offset + i * size)[0] == 1
    )


for path in (apk, aab):
    checked = 0
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            if name.endswith(".so") and ("arm64-v8a" in name or "x86_64" in name):
                checked += 1
                align = min_load_alignment(z.read(name))
                if align < PAGE:
                    failures.append(f"{path}: {name} is aligned to {align:#x}, needs 16 KB")
    print(f"{path}: {checked} 64-bit libraries checked")
    if not checked:
        failures.append(f"{path}: no 64-bit libraries found")

if subprocess.run([f"{tools}/zipalign", "-c", "-P", "16", "4", apk]).returncode:
    failures.append("APK is not zip-aligned for 16 KB pages")

badging = subprocess.run([f"{tools}/aapt2", "dump", "badging", apk], check=True, capture_output=True, text=True).stdout
print("\n".join(line for line in badging.splitlines() if line.startswith(("package:", "minSdk", "targetSdk", "uses-permission", "application-label:"))))
for needed in ("name='com.quickrecharge.app'", "targetSdkVersion:'36'", "com.android.vending.BILLING"):
    if needed not in badging:
        failures.append("missing " + needed)
if "application-debuggable" in badging:
    failures.append("release APK is debuggable")

print("\n".join("FAIL " + f for f in failures) or "PLAY BUILD OK")
sys.exit(bool(failures))
