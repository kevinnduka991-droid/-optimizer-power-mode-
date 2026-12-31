#!/usr/bin/env python3
"""Build optimizer-test-plan.xlsx with the Python standard library only.

Why hand-rolled XML: the project must build on a machine with no pip, no
openpyxl and no Excel. An .xlsx file is a zip of XML parts, so this script
writes exactly the parts Excel needs.

Run: python3 test-plan/build_test_plan.py
Out: optimizer-test-plan.xlsx
"""

from __future__ import annotations

import os
import zipfile
from datetime import datetime, timezone
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "optimizer-test-plan.xlsx")

LIME = "C9FF3D"
ORANGE = "FF6B2C"
BG = "070907"
SURFACE = "10130F"
SURFACE_2 = "171B15"
LINE = "272D24"
TEXT = "F1F5E9"
MUTED = "858D7C"


class Cell:
    __slots__ = ("value", "style")

    def __init__(self, value, style=3):
        self.value = value
        self.style = style


def col_letter(index: int) -> str:
    """0 -> A, 25 -> Z, 26 -> AA."""
    out = ""
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        out = chr(65 + rem) + out
    return out


def xml_text(value) -> str:
    return escape(str(value), {'"': "&quot;"})


def cell_xml(ref: str, cell: Cell) -> str:
    value = cell.value
    style = cell.style
    if value is None or value == "":
        if style != 3:
            return f'<c r="{ref}" s="{style}"/>'
        return ""
    if isinstance(value, bool):
        value = "Yes" if value else "No"
    if isinstance(value, (int, float)):
        return f'<c r="{ref}" s="{style}"><v>{value}</v></c>'
    text = xml_text(value)
    return (
        f'<c r="{ref}" s="{style}" t="inlineStr">'
        f'<is><t xml:space="preserve">{text}</t></is></c>'
    )


def row_xml(row_number: int, cells: list[Cell], height: float | None) -> str:
    attrs = f'r="{row_number}"'
    if height:
        attrs += f' ht="{height}" customHeight="1"'
    body = "".join(
        cell_xml(f"{col_letter(index)}{row_number}", cell)
        for index, cell in enumerate(cells)
    )
    return f"<row {attrs}>{body}</row>"


def sheet_xml(
    rows: list[tuple[float | None, list[Cell]]],
    widths: list[float],
    freeze: str | None = None,
    merges: list[str] | None = None,
    autofilter: str | None = None,
    validations: list[tuple[str, str]] | None = None,
) -> str:
    max_cols = max(len(cells) for _, cells in rows)
    max_rows = len(rows)
    dimension = f"A1:{col_letter(max_cols - 1)}{max_rows}"

    cols = "".join(
        f'<col min="{i + 1}" max="{i + 1}" width="{width}" customWidth="1"/>'
        for i, width in enumerate(widths)
    )

    pane = ""
    sheet_view_extra = ""
    if freeze:
        col = "".join(ch for ch in freeze if ch.isalpha())
        row = "".join(ch for ch in freeze if ch.isdigit())
        x_split = len(col) - 1 if col else 0
        y_split = int(row) - 1 if row else 0
        pane = (
            f'<pane xSplit="{x_split}" ySplit="{y_split}" '
            f'topLeftCell="{freeze}" activePane="bottomRight" state="frozen"/>'
            if x_split and y_split
            else (
                f'<pane ySplit="{y_split}" topLeftCell="{freeze}" '
                f'activePane="bottomLeft" state="frozen"/>'
                if y_split
                else f'<pane xSplit="{x_split}" topLeftCell="{freeze}" '
                f'activePane="topRight" state="frozen"/>'
            )
        )
        sheet_view_extra = '<selection pane="bottomRight" activeCell="A2" sqref="A2"/>'

    sheet_data = "".join(
        row_xml(index + 1, cells, height)
        for index, (height, cells) in enumerate(rows)
    )

    merge_xml = ""
    if merges:
        merge_xml = (
            f'<mergeCells count="{len(merges)}">'
            + "".join(f'<mergeCell ref="{ref}"/>' for ref in merges)
            + "</mergeCells>"
        )

    filter_xml = f'<autoFilter ref="{autofilter}"/>' if autofilter else ""

    validation_xml = ""
    if validations:
        items = "".join(
            f'<dataValidation type="list" allowBlank="1" showErrorMessage="1" '
            f'errorTitle="Use a listed value" error="Pick Pass, Fail or Blocked." '
            f'sqref="{sqref}"><formula1>"Pass,Fail,Blocked"</formula1></dataValidation>'
            for sqref, _ in validations
        )
        validation_xml = f'<dataValidations count="{len(validations)}">{items}</dataValidations>'

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<dimension ref="{dimension}"/>'
        '<sheetViews><sheetView tabSelected="0" workbookViewId="0">'
        f"{pane}{sheet_view_extra}"
        "</sheetView></sheetViews>"
        '<sheetFormatPr defaultRowHeight="15"/>'
        f"<cols>{cols}</cols>"
        f"<sheetData>{sheet_data}</sheetData>"
        f"{merge_xml}{filter_xml}{validation_xml}"
        '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>'
        '<pageSetup orientation="landscape" fitToWidth="1"/>'
        "</worksheet>"
    )


def title_row(text: str, span: int = 6, height: float = 34) -> tuple[float, list[Cell]]:
    cells = [Cell(text, 1)] + [Cell(None, 1) for _ in range(span - 1)]
    return height, cells


def header_row(values: list[str], height: float = 32) -> tuple[float, list[Cell]]:
    return height, [Cell(value, 2) for value in values]


def body_row(values: list, height: float | None = 48) -> tuple[float | None, list[Cell]]:
    return height, [
        value if isinstance(value, Cell) else Cell(value, 3) for value in values
    ]


# ---------------------------------------------------------------------------
# Sheet 1: Read me
# ---------------------------------------------------------------------------
readme_rows: list[tuple[float | None, list[Cell]]] = [
    title_row("OPTIMIZER / POWER MODE", 6, 40),
    body_row(["Test plan and setup guide", Cell("v8.4", 5), "", "", "", ""], 22),
    body_row(
        [
            "The goal",
            "Keep an Android phone alive for as long as possible, aiming at a ten hour target, while the phone stays usable: calls, messages, the keyboard and the home screen keep working. There is no allow list: Power Mode starts itself at 30% and manages screen brightness, timeout and cached apps in safe mode (default, no accessibility). Optional strict mode uses accessibility to show an Allow / Keep optimised prompt for apps unused for 30 minutes, and can be paused for 30 minutes or turned off anytime.",
            "",
            "",
            "",
            "",
        ],
        62,
    ),
    body_row(
        [
            "The honest promise",
            "No app can guarantee ten hours. The product promise is: make the battery last measurably longer, and steer towards the target. Publish measured results only, never a promised number of hours.",
            "",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "The one rule",
            "Nothing here has been proven until it runs on a real phone. Every row in the test plan needs a Pass, Fail or Blocked result, plus the Diagnostics log if something broke.",
            "",
            "",
            "",
            "",
        ],
        52,
    ),
    header_row(["Sheet", "What it is for", "When to use it", "", "", ""], 26),
    body_row(
        [
            "Setup",
            "Every step from unzip to a running session, including the one manual Supabase dashboard switch.",
            "First run, and when you rebuild the project.",
            "",
            "",
            "",
        ],
        42,
    ),
    body_row(
        [
            "Test plan",
            "The ten on-phone tests. Each has exact steps, a pass line and what failure looks like.",
            "Every build, on every phone you support.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Drain log",
            "Two pre-filled ten hour logs: one with Power Mode, one without. This is where the measured claim comes from.",
            "After the functional tests pass.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Troubleshooting",
            "The failures we already expect: OEM battery managers, accessibility restricted settings, Metro, Supabase rules, duplicates.",
            "When a test fails.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Cloud + security",
            "How to apply database migrations 001, 002 and 003, run the 16 live security checks (16/16 passed live on 22 Dec 2026), and verify the data by hand.",
            "Before the first sync test, and before any beta.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Privacy rule",
            "The log and the backend store event names and counts only. Never app names, screen content, keystrokes, locations or the apps a person opens. If a test asks you to record an app name, it is written here by a human, never uploaded by the app.",
            "",
            "",
            "",
            "",
        ],
        62,
    ),
]

# ---------------------------------------------------------------------------
# Sheet 2: Setup
# ---------------------------------------------------------------------------
setup_rows: list[tuple[float | None, list[Cell]]] = [
    header_row(["#", "Step", "Do this", "Expected result", "If it fails", ""], 30),
    body_row(
        [
            1,
            "Check the phone",
            "Android 8.0 or newer. Turn on Developer options, then USB debugging. Plug in the cable and accept the RSA prompt.",
            "`adb devices` lists one phone as `device`, not `unauthorized`.",
            "Change the cable, revoke USB debugging authorisations, or install the OEM USB driver.",
            "",
        ],
        62,
    ),
    body_row(
        [
            2,
            "Unzip and open a terminal",
            "Open a terminal in the project folder (the one containing `package.json`).",
            "`node -v` prints 18 or newer.",
            "Install Node 18+ from nodejs.org, then reopen the terminal.",
            "",
        ],
        48,
    ),
    body_row(
        [
            3,
            "Install the tools",
            "Install Android Studio with SDK 35 and build-tools 35.0.0. Install JDK 17. Set ANDROID_HOME if setup cannot find the SDK.",
            "`node setup.js` prints the SDK path and JDK 17.",
            "Android Studio > SDK Manager > SDK Platforms > Android 15 (API 35).",
            "",
        ],
        58,
    ),
    body_row(
        [
            4,
            "Create the Supabase project (optional)",
            "Create a project at supabase.com. Copy the Project URL and the publishable / anon key from Project Settings > API.",
            "You have a URL like https://abcd.supabase.co and a key that is NOT service_role.",
            "The app still works fully offline; cloud sync simply stays off.",
            "",
        ],
        64,
    ),
    body_row(
        [
            5,
            "Apply the database",
            "In the Supabase SQL editor, run `supabase/migrations/001_schema.sql`, then `002_security_hardening.sql`, then `003_v8_unlimited_apps.sql`. Order matters.",
            "All three migrations finish without error. Seven tables exist and sessions.allowed_app_count accepts 0-500.",
            "Read the first error line. A failure usually means part of 001 was applied before.",
            "",
        ],
        64,
    ),
    body_row(
        [
            6,
            "The only manual dashboard step",
            "Supabase Dashboard > Authentication > Providers (or Sign In / Providers) > Anonymous sign-ins > enable. Save.",
            "Visible: Anonymous sign-ins is ON.",
            "Without it, sync fails with 422 or 400 at /auth/v1/signup. The app logs `sync_unreachable`.",
            "",
        ],
        58,
    ),
    body_row(
        [
            7,
            "One command",
            "`node setup.js --supabase-url https://YOUR-REF.supabase.co --supabase-key YOUR-PUBLISHABLE-KEY`",
            "It writes config, installs libraries, builds and installs the debug APK, enables Accessibility, grants settings over adb, then starts Metro.",
            "Read the last red line. Build errors quote the file and line.",
            "",
        ],
        64,
    ),
    body_row(
        [
            8,
            "If you skip the phone flags",
            "`node setup.js --skip-build --skip-adb` only installs libraries and writes config.",
            "Useful on a new laptop with no phone attached.",
            "Nothing is installed on a phone; run again with the phone connected.",
            "",
        ],
        48,
    ),
    body_row(
        [
            9,
            "Open the app",
            "Open QuickRecharge. A debug build bypasses the trial/licence gate for testing and uses Google's test ad unit. A release build gets a 30-day free trial from first launch; after expiry it shows a locked paywall saying Payments are not open yet. Payments are deliberately closed in v8.3. Turn on the three core accesses: Screen control, Stay awake, Session status. App blocker/accessibility is NOT required for safe mode; it is optional advanced strict mode under Strict app blocking.",
            "Debug: 3/3 core are ON, Setup shows Safe mode ready and Trial & licence shows DEV. Release: fresh install shows 30-DAY FREE TRIAL with days left, Payments NOT OPEN YET and a disabled Payments are not open yet button; after simulated expiry the app locks.",
            "See Troubleshooting. On some phones Accessibility needs Allow restricted settings first.",
            "",
        ],
        58,
    ),
    body_row(
        [
            10,
            "Arm automatic protection",
            "Return to the QuickRecharge screen once so the 30% watcher starts even with accessibility off. Press Start Power Mode for a manual session, or unplug and let the battery reach 30% to see it start itself. Safe mode lets unused apps open freely; only turn on strict mode if you want the Allow / Keep prompt.",
            "The ongoing notification says Auto-start armed (or Power Mode). At 30% unplugged the active screen opens tagged AUTO-STARTED AT 30%. In safe mode unused apps open; with strict mode + accessibility on they show Allow / Keep optimised.",
            "Check Diagnostics for watcher_start_blocked or blocker_connected (strict mode only). Safe mode works with accessibility off.",
            "",
        ],
        58,
    ),
    body_row(
        [
            11,
            "Reset between runs",
            "End Power Mode (restores settings). To clear app data (including the local recent-use map): `adb shell pm clear com.optimizer`.",
            "Setup screen returns, with your original brightness and timeout restored. Ending at or below 30% pauses auto-start until charged above 30%.",
            "If brightness stayed dim, reopen the app once: startup recovery restores it.",
            "",
        ],
        58,
    ),
    body_row(
        [
            12,
            "Check Privacy and Keep alive",
            "On the dashboard footer tap `Privacy →` and `Keep alive →`. In Diagnostics check the crash-reports switch is OFF by default.",
            "Privacy lists what is stored on the phone and shows `Local only` when cloud is not configured. Keep alive shows watcher health, last tick, your detected brand guide and a Restart watcher button. Crash opt-in is OFF until you turn it on.",
            "If watcher health shows STALE or STOPPED, read the OEM guide and tap Restart watcher. Capture Diagnostics.",
            "",
        ],
        70,
    ),
]

# ---------------------------------------------------------------------------
# Sheet 3: Test plan
# ---------------------------------------------------------------------------
test_rows: list[tuple[float | None, list[Cell]]] = [
    header_row(
        [
            "ID",
            "Area",
            "Steps",
            "Pass criteria",
            "Fail looks like",
            "Priority",
            "Result",
            "Notes / Diagnostics log",
        ],
        34,
    ),
    body_row(
        [
            "T1",
            "Safe default and optional strict prompt",
            "Use a debug build (licence bypass) or an unlocked release. 1. With accessibility off, start Power Mode and open an app unused in the last 30 minutes: it must open freely (safe mode). Confirm Strict app blocking shows OFF · SAFE DEFAULT. 2. Attempt to turn on strict mode: a warning dialog explains accessibility and can be cancelled. Turn it on and enable QuickRecharge app blocker in Android accessibility. 3. Open two apps, return to QuickRecharge so they are recent, then start Power Mode. 4. Open either recent app (no prompt) then an app not used in the last 30 minutes. 5. Tap Keep optimised. 6. Repeat with another unused app and tap Allow for 30 min. 7. Screen off then on while that allowed app is visible: no repeated prompt. 8. Pause prompts for 30 minutes from the session notification, Quick Settings tile or Active screen; an unused app should open until resumed. 9. End the session and turn strict mode off: unused apps open freely again.",
            "Safe mode is the default and never prompts or blocks app launches with accessibility off. Turning strict mode on requires explicit confirmation; strict only intercepts when accessibility is bound, the session is active and prompts are not paused. In strict mode, recent apps open freely; unused apps show Allow / Keep optimised. Keep sends Home and increments Blocked; Allow opens for 30 min and increments Recent. Pause stops prompts and Resume restores them; the Quick Settings tile never enables strict mode silently. Turning strict mode off (or ending the session) dismisses any prompt and returns to safe mode. The notification, tile and Active screen show paused/active truth. No accessibility is required for safe 30% auto-start, session clock or screen control.",
            "Safe mode prompts or blocks apps; strict mode enables silently or prompts without accessibility; pause/resume does nothing; prompt loops or cannot be dismissed; Allow does not open; Blocked does not change; repeated prompt on unlock; Active/Diagnostics claim strict is active when accessibility is off; turning strict off leaves an overlay or still prompts.",
            "Must pass",
            "Pass",
            "Old strict prompt flow verified on Itel A673L / Android 15; new safe-default/optional-strict flow phone-verified 23 Dec 2026 on the CI 51329904420 standaloneTest APK (v8.0/code 12): with accessibility off Setup showed 3/3 ON + Safe mode is ready, 31% did not start, exactly 30% auto-started within ~1 min (AUTO-STARTED AT 30%, brightness 220→135, timeout 15000) and Calculator opened freely; strict warning dialog shown, TURN ON led to Android accessibility settings, and after binding BlockerService unused Calculator Allow opened + recorded Recent (reopened free), unused Notebook Keep optimised sent Home (1 BLOCKED, launcher focused), pause/resume worked from notification, Quick Settings tile, Setup and Active screens (paused VLC opened freely; tapping tile to resume restored prompts); tapping the tile while a Calendar prompt was open dismissed the overlay and left Calendar focused; after strict off the tile showed Strict off and tapping it only opened QuickRecharge (strict stayed OFF · SAFE DEFAULT); Battery Saver OFF state and system settings launch worked; manual Start at 44% clamped 220→135 and Active End restored brightness 220 / manual mode 0 / timeout 15000 / stay_on 0 (Summary: 3m, 44→44, 5 recent, 1 blocked). Phone left restored: mock battery reset, accessibility off/unbound, strict off safe default, QS tile removed, 45% USB charging, watcher running, no overlay. Prompt dismissal uses the same blocker-state broadcast verified via the tile pause; Setup is not reachable while a session is active, so turn-strict-off-while-a-prompt-is-open was verified by code/unit/static coverage rather than a separate screen tap.",
        ],
        124,
    ),
    body_row(
        [
            "T2",
            "No six-app cap",
            "1. Use or Allow seven different launchable apps so each is in the 30-minute recent window. 2. Open each again; none should prompt. 3. End the session and check the Supabase sessions row: allowed_app_count carries the recent count, not a cap at 6. 4. Run the security script: count 7 is accepted, 501 is rejected.",
            "No picker and no six-app cap exist. Seven or more recent apps open freely, the Recent counter shows the real count, the database accepts 0-500 and rejects 501.",
            "A seventh app is refused; Recent stops at 6; the database still rejects 7; a whitelist or picker screen remains.",
            "Must pass",
            "Pass",
            "Live 22 Dec 2026 on Itel A673L / Android 15 (build 945bebf9, live Supabase): opened 7 apps before start; Active showed 7 RECENT APPS; cloud session d24d2704-2f92-46d4-9d45-fc5066ee1989 had allowed_app_count: 7; reopening all 7 prompted none; unused VLC got Allow (opened, prompt_allowed); unused Shazam got Keep optimised (Home, blocked) and relaunching prompted again. Migration 003 live; 16/16 security checks confirmed 7 accepted / 501 rejected. New build 0b35090c fresh run also recorded allowed_app_count: 7.",
        ],
        112,
    ),
    body_row(
        [
            "T3",
            "Calls, messages and essentials",
            "During an active session: 1. Make a call from the dialer and receive one. 2. Open the default SMS app and type. 3. Open the keyboard in a recent app. 4. Press Home, open Settings, trigger a permission dialog, open the notification shade and quick settings. 5. Tap the QuickRecharge notification.",
            "Calls connect both ways, SMS opens, the keyboard appears, Home/Settings/dialogs/shade all work. None is prompted or treated as an unused app. The notification opens QuickRecharge.",
            "Dialer, SMS, keyboard, Settings or Home is prompted or sent Home; answering a call is impossible; notification does nothing.",
            "Must pass",
            "Pass",
            "Exercised on v8 / Itel A673L: Settings, Home/launcher and system prompts stay allowed without prompt; essentials allow-list unchanged since v7.4.",
        ],
        108,
    ),
    body_row(
        [
            "T4",
            "Auto-start at 30%",
            "Use a debug build or an unlocked release. 1. Charge above 30% (for example 35%), leave Power Mode off, and confirm Setup shows Armed for 30% with Watcher ON. 2. At 31%+ while unplugged, confirm it does not start. 3. Let the battery reach 30% unplugged (or use a test device calibrated to 30). 4. Repeat once while charging at 30%: it must wait. 5. Fresh install or restart the watcher while the battery is below 30% (for example 28%) and wait two minutes unplugged: it must NOT auto-start; Setup/notification shows Waiting for 30%. Charge to exactly 30% unplugged and confirm it starts. 6. Reboot the phone and confirm the watcher returns armed above 30%.",
            "Never starts above 30%. Never starts below 30% — including 28% on fresh install, watcher restart or skipped readings. At exactly 30% unplugged it starts on its own within about a minute; the active screen is tagged AUTO-STARTED AT 30%. Charging waits and starts once unplugged at 30%. If 30 is skipped entirely, it waits for the battery to reach 30% again (next charge above 30% and drop back); manual Start always works. After reboot the watcher restarts via BOOT_COMPLETED.",
            "Starts at 31% or above; starts below 30% (for example 28%); never starts at 30%; starts while charging; reboot leaves the watcher off; no notification appears.",
            "Must pass",
            "Partial — below-30 wait phone-verified on v8.4; positive exact-30 re-test blocked",
            "31 Dec 2026, Itel A673L / Android 15, v8.4/code 16 standaloneTest APK CI 52883725895 (SHA-256 6f0dbc3a…): fresh install at real 24% unplugged (sticky 25%) did NOT auto-start over several minutes; notification showed Auto-start waiting for 30% / Battery 24% • waits for 30%; TEST_STATUS active=false level=24 startLevel=none elapsedMinutes=0 watcher=true; no AUTO-STARTED log and no AdActivity. The later 24% session seen during phone use was confirmed MANUAL: after Wi-Fi adb returned at 04:11 WAT TEST_STATUS showed active=true level=18 startLevel=24 elapsedMinutes=56 (exact-30 auto-start would record 30); TEST_END_SESSION returned ended level=18, status active=false level=18 watcher=true, brightness 32 / mode 0 / timeout 15000 restored. Clean release install at real 18% shows Auto-start waiting for 30% / Battery 18% • waits for 30%; daily tooling B9 at 18% also recorded no active session. Unit tests (13 AutoStartPolicyTest, 69 Kotlin total) cover levels 29/28/27/0 waiting, 30 starting only unplugged, charging wait and suppression clearing only above 30; the old v8.0–v8.3 level<=30 catch-up that auto-started at 28% and 27% (31 Dec v8.3 test) is removed. Exact-30 positive start, charging wait, suppression/re-arm and reboot re-test on v8.4 are blocked: phone at 18%, no charger connected, mock levels ignored because BatteryReader uses live BATTERY_PROPERTY_CAPACITY. Historical v8.0 builds 50201843523 / 50272935406 had verified exact-30, AUTO-STARTED AT 30% tag, charging wait and BootReceiver.",
        ],
        132,
    ),
    body_row(
        [
            "T5",
            "Manual End below 30%",
            "1. With the battery at or below 30%, start Power Mode manually (or let it auto-start). 2. End Power Mode. 3. Wait two minutes unplugged: auto-start must stay paused and must not restart. 4. Charge above 30% (for example 32%), unplug, then let the battery reach 30% again; auto-start should be armed again. 5. While paused below 30%, press Start Power Mode manually to confirm manual start still works.",
            "Ending at or below 30% sets suppression. Nothing restarts while the battery is at or below 30%. Manual start works. Suppression clears once the battery rises above 30%, and auto-start works at the next 30%. Ending above 30% does not suppress.",
            "Session immediately restarts after End below 30%; suppression never clears above 30%; manual Start is blocked; ending above 30% wrongly suppresses.",
            "Must pass",
            "Pass (historical builds; v8.4 re-test blocked)",
            "Itel A673L earlier builds: End at 24/30 sets suppression and notification immediately; nothing restarts; charging/reset above 30 clears suppression; manual Start works while suppressed. v8.4 changes only the below-30 wait branch (suppression still clears only above 30; unit tests); positive phone re-test pending a charger (phone at 18%).",
        ],
        120,
    ),
    body_row(
        [
            "T6",
            "Screen control and policy",
            "1. Note your normal brightness and screen timeout. 2. Run a session as the battery falls through 45%, 20% and 8% (or use a test phone over a day). 3. Read the level, brightness and timeout on the active screen at each band. 4. Plug in the charger during the session, wait a couple of minutes, then unplug. Check the Active clock pauses while charging and the session Summary excludes charging time. 5. End the session.",
            "Brightness is never brighter than the original and timeout never longer. Levels move FULL > BALANCED > CONSERVE > RESERVE with cut-offs at 45%, 20% and 8%; trimming starts below 20% and keeps recent/always-allowed apps. Charging pauses control, restores settings and pauses the on-battery session clock; unplugging resumes. The Summary reports only on-battery runtime and marks when charging occurred. End restores brightness and timeout exactly.",
            "Screen gets brighter or timeout gets longer; settings are not restored after End or while charging; charging leaves the screen dim; charging time inflates the session clock or Summary; policy reason is unreadable.",
            "Must pass",
            "Pass",
            "Itel A673L: clamp truth verified (59/auto/15s -> mode 0, brightness 59, timeout 15s; UI 23%/15s, TRIMMING); CONSERVE applied and restored; End restores exactly; force-stop/reopen/End recovers baseline 200/auto/60s with no orphan overlay. 20 Dec final build: unplugged session counted 1m, stayed 1m through ~2m15 simulated charging, resumed to 2m after unplug; End restored 59/auto/15000/stay_on 0; Summary showed 2m with 'charging paused the clock'.",
        ],
        112,
    ),
    body_row(
        [
            "T7",
            "Trial, payments-closed lockout and activation ad",
            "1. In the debug build confirm Setup shows Trial & licence DEV and Power Mode can start (debug bypass for testing). 2. Install a release APK on a clean install (uninstall any older build first). 3. Confirm Setup shows 30-DAY FREE TRIAL with 30 days left, Diagnostics shows Trial active and Payments NOT OPEN YET, and the Trial & licence screen shows the disabled Payments are not open yet button. 4. Tap Buy/Restore if present: no browser/checkout opens and the honest Payments are not open yet message appears. 5. Start a manual session: no ad appears. 6. Simulate/backdate the stored trial_started_at past 30 days on a test-capable build (or use the JVM TrialPolicy tests for the boundary) and relaunch: the app is locked on the paywall, the watcher stops and any active session ends with brightness/timeout restored, and no ad is requested while locked. 7. With trial active, trigger automatic activation at exactly 30% (or the test receiver/auto-start path): confirm the app is requested to open, the dark overlay appears, a fullscreen Google test interstitial (debug/standaloneTest) or owner AdMob unit (release) shows first, dismissing continues into QuickRecharge. 8. If Android blocks the background open, open the app manually and confirm the pending ad shows before the app content; confirm Diagnostics records activation_ad_triggered / ad_shown / ad_dismissed (or ad_load_failed + graceful continue). 9. Confirm manual Start never sets pending_activation_ad or shows an ad.",
            "Fresh release starts with 30 days free and payments clearly not open; no checkout is launched. After 30 days the app locks, watcher stops, active session ends cleanly and no ad is shown. Automatic 30% activation shows the fullscreen ad first (or shows it on next open if background launch is blocked); ad failure/timeout never blocks the app; manual starts show no ad; debug/standaloneTest use Google test ads.",
            "Release takes payment or shows live pricing; paywall implies payments open; trial never expires; locked app still runs watcher or shows ads; manual start shows an ad; ad failure leaves the overlay stuck; release uses test ad unit or debug uses owner unit.",
            "Must pass",
            "Pass (production AdMob fill open)",
            "31 Dec 2026 Itel A673L / Android 15, CI 52863677321 (commit 9b85713), 68 Kotlin tests + 136 static checks green. Release APK SHA-256 bdb96229…: fresh install showed LICENCE 30D TRIAL / WATCHER ON, TRIAL ACTIVE with 30 days left, PAYMENTS ARE NOT OPEN YET / Checkout is switched off for now (no price/checkout). Old v8.3 behavior (bug fixed in v8.4): auto-start fired at 28% and 27% through the missed-crossing fallback, showing AUTO-STARTED AT 28% / 27% and applying brightness 15 / timeout 30 s. Clock +31 days (auto_time off) stopped PowerService, ended the active session, restored brightness/mode/timeout 32 / 0 / 300000, and showed LOCKED · TRIAL ENDED with Payments are not open yet … Nothing was charged. Launching --ez auto_activation_ad true while locked kept MainActivity focused with no AdActivity/ad log. standaloneTest APK SHA-256 ceca1587…: manual TestControlReceiver start showed no ad; direct activation extra and clean-state automatic start (then at 28%, old behavior) opened Google's fullscreen Test Ad first (AdActivity), dismissing returned to MainActivity with no crash/orphan overlay, TEST_END_SESSION restored 32 / 0 / 300000. AdMob production serving/fill remains open: release owner AdMob unit returned no production ad fill within the 7 s window — confirm AdMob account/app registration, production serving/fill and policy compliance before publishing. Earlier v8.2 historical test (checkout now disabled): 30 Dec 2026 release CI 52718344448 verified test-mode purchase, unlock, offline relaunch, admin revoke and reinstall lock; backend test mode and migration 004 remain live but are not reachable from the app (PAYMENTS_OPEN = false).",
        ],
        112,
    ),
    body_row(
        [
            "T8",
            "Diagnostics, cloud and privacy",
            "1. Cause a prompt Allow and Keep optimised, then start and end a session. 2. Open Diagnostics and check events and counts (for example prompt_needed, prompt_allowed, blocked, auto_started, session_started, sync_flushed). 3. With another app in the foreground, run `adb shell am crash com.optimizer`: no QuickRecharge screen may open over the other app. Reopen QuickRecharge: the recovery dialog appears with Copy. 4. Turn on airplane mode, press Send log, then go back online and check the queue clears. 5. In Supabase check sessions and battery_samples for the device. 6. Re-send the same batch and check there are no duplicate rows.",
            "Log shows event names and counts only, never app names, package names, text or screen content. A background crash is recorded locally and dies quietly: the other app stays in front and no crash screen opens. Next open shows the recovery dialog with Copy. Offline logs queue and upload later. Cloud has one completed session row with end_level set, battery samples, and no second active row. Re-sending is idempotent and creates no duplicates.",
            "Log contains app/package names or screen content; a background crash opens a full-screen QuickRecharge/CrashActivity over another app; crash record is lost; queue never drains; duplicate rows; two active sessions; end_level is null; session rows missing.",
            "Must pass",
            "Pass",
            "Live 22 Dec 2026 (Itel A673L / Android 15, live Supabase): session d24d2704... completed with start/end level 25, 7 battery_samples and 71 diagnostic_logs; diagnostic payload keys were only at,count,event,schema (no package/app/screen strings). Offline SEND LOG (airplane mode) queued 1 item / 38 rows (sync_offline); after going online and retrying/auto-flushing it uploaded (sync_flushed), cloud diagnostic_logs went 24 -> 38 unique rows (no duplicates). First run exposed a sample-before-session RLS race (sync_rejected); fixed in commit 0b35090c (CI 50942665065, 109 checks). New-build fresh regression: session b8898218... active then completed at level 47 with allowed_app_count 7, 7 battery_samples, 24 diagnostics, no sync_rejected, exactly 1 user/device/profile. Background crash guard verified on builds 50317441914 and 50569060969 (Calculator stayed foreground, no CrashActivity; recovery dialog Copy/OK); not re-run on 0b35090c (sync-only change). On-device Delete my data verified on build 50286786755; live in-app cloud device-row delete not separately exercised.",
        ],
        112,
    ),
    body_row(
        [
            "T9",
            "Ten-hour drain comparison",
            "Run the Drain log twice on the same phone with the same screen-on pattern, same apps and no charging: Run A with Power Mode off (baseline), then Run B with Power Mode on. Use the same starting level and read the same battery readings at fixed intervals. Aim for the full ten-hour window and record both runs honestly.",
            "Run B lasts measurably longer than Run A and both logs are complete. Record the real difference; do not round in your favour. Ten hours is the target, never a guarantee. If Run B is not longer, or the difference is small, that is the finding.",
            "One log is incomplete, the phone charged mid-run, usage was different, or only the best run is reported.",
            "Release gate",
            "Partial pass — one v8.2 pair",
            "29–30 Dec 2026 completed matched 10-hour pair on Itel A673L / Android 15 (same 10 s logger protocol, 100% start, 0 charging/counter-rise/positive-current rows): Run A (27 Dec, Power Mode OFF, reused untouched) 3,597 rows / 600.07 min, 100→44%, brightness 220, mean current −277.9 mA, counter 2,810 mAh (281.0 mA endpoint), regression 288.7 mA. Run B (29–30 Dec, Power Mode ON, v8.2/code 14) 3,596 rows / 600.05 min, 100→69%, brightness 15 for 1,312 rows and 30 for 2,284 rows, mean current −160.7 mA, counter 1,550 mAh (155.0 mA endpoint), regression 167.2 mA. Result: B drew 117.2 mA / 42.2% less mean current, 126.0 mA / 44.8% less charge-counter endpoint and 121.6 mA / 42.1% less regression slope; projections 17.99→31.11 h (+13.12 h), 17.80→32.26 h (+14.47 h) and 17.32→29.91 h (+12.59 h). v8.2 fixed the v8.1 SAVER brightness-application gap (live fuel-gauge capacity + verified settings writes; brightness dropped 30→15 within ~60 s at 80%). Earlier: v8.1 pair (28–29 Dec) cut mean current 14.9% and counter 16.5% (~+3.2–3.5 h) with SAVER brightness stuck at 200 from 80% to 61%; old-policy Run B (27 Dec) gave no saving and is preserved; 29 Dec partial run at 41% was stopped and is not a result. Limits: one matched pair only, time of day close but not identical (A 20:35–06:35, B 19:06–05:06 WAT), screen-on wake-lock scenario, battery mock froze voltage/temp all run, trimming not isolated, phone PIN-locked so started via standaloneTest receiver. Supports more than 10 extra projected hours in this one scenario ONLY, not a general guarantee; repeat pairs, other phones and real-use tests remain. Raw logs in measurements/2026-12-27, 2026-12-28 and 2026-12-29.",
        ],
        124,
    ),
    body_row(
        [
            "T10",
            "Realistic daily-use A/B",
            "Use the v8.4 standaloneTest APK and DAILY_USE_PROTOCOL.md. Keep the phone settings normal (brightness 32 manual, timeout 15 s, strict off, accessibility off, Battery Saver off). Charge to 95–100%, set ADB_SERIAL, unplug charger, run tools/daily_ab.sh start A1; use the phone normally with no mid-day charging for at least 24 h (or until ≤10%), then tools/daily_ab.sh stop A1. Repeat in order B1, A2, B2; B arms the normal 30% watcher and must auto-start at exactly 30% with no manual Start. Then tools/daily_ab.sh report.",
            "At least two valid days per arm (four days minimum per pair). CSV validates with no charging rows, starts ≥95%, runs ≥23 h or ends ≤10%, arm A has no active/auto row, arm B auto-starts with start_level=30 and no manual active row; same phone/build/settings; report each day's screen-on hours, unlocks, discharge hours and usage-normalized drain (mAh/discharge h, %/discharge h, mAh/screen-on h) with limits.",
            "Any charging row, wrong arm state, B auto-start at any level other than 30, manual start in B, no auto-start in B, below-95% start, short day, missing logger/Power Mode state, or claiming a general 10-hour guarantee from one phone's days.",
            "Release gate",
            "Not started — blocked (phone 18%, no charger)",
            "v8.4 tools built and CI green (commit 7b4b208, CI 52883725895: 140 static checks, 69 Kotlin tests, 24 backend tests): standaloneTest DailyLoggerService (no wake lock, no battery mock, no forced charging), tools/daily_ab.sh, tools/daily_use_report.py, measurements/2026-12-31/DAILY_USE_PROTOCOL.md. Validation tested locally with synthetic CSVs (valid B at 30; rejects B start_level 28, A active, charging row; allows day ending ≤10%). Short tooling-only dry run on phone 31 Dec 2026 at 18% with DAILY_ALLOW_LOW=1 (labels A9/B9, /tmp/opencode/daily-tooling, NOT evidence): start/stop/pull/validate worked, A9 logged 3 rows over 77 s, B9 recorded no active session at 18%, normal restored; exposed and fixed a ms timestamp bug in the report (unix_time ms now normalised to seconds; synthetic ms/seconds 24 h CSVs both validate at 23.9833 h, max gap 60 s). Zero valid daily-use days run: phone cleaned to fresh v8.4 release APK at 18%, no charger. Must not be presented as daily-use proof until ≥2 valid days per arm exist.",
        ],
        124,
    ),
]

# ---------------------------------------------------------------------------
# Sheet 4: Drain log
# ---------------------------------------------------------------------------
drain_rows: list[tuple[float | None, list[Cell]]] = [
    header_row(
        [
            "Run",
            "Elapsed min",
            "Clock time",
            "Battery %",
            "Charging?",
            "Policy level",
            "Brightness %",
            "Screen on?",
            "What you did (same in both runs)",
            "Notes",
        ],
        34,
    ),
]
for run, label in (
    ("A", "A - Power Mode OFF (baseline)"),
    ("B", "B - Power Mode ON"),
):
    drain_rows.append(
        body_row(
            [
                Cell(label, 7),
                "",
                "",
                "",
                "No",
                "",
                "",
                "",
                "",
                "",
            ],
            24,
        )
    )
    for minute in range(0, 601, 20):
        drain_rows.append(
            body_row(
                [
                    run,
                    minute,
                    "",
                    "",
                    "No",
                    "",
                    "",
                    "Yes",
                    "",
                    "",
                ],
                20,
            )
        )
drain_rows.append(
    body_row(
        [
            "Rule",
            "Run A = Power Mode OFF (baseline); Run B = Power Mode ON. Start both runs at the same battery level, time of day and screen-on pattern with the same apps so the only intended difference is Power Mode. Do not charge during a run. Aim for the full ten-hour window; record the measured difference honestly.",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
        ],
        46,
    )
)

# Measured short runs on 18 Dec 2026 (not a completed ten-hour test). These
# rows are filled from the raw CSV logs on the test phone.
def _measured_rows():
    return [
        [
            "A",
            "12:23:11–12:41:32 (18.35 min, 108 samples). Power Mode OFF. Calculator foreground, screen kept awake by keypad taps, Wi-Fi on, brightness 220 manual, timeout 15000 ms, unplugged.",
            "100% -> 99%",
            "No",
            "Off (baseline)",
            "220",
            "Yes",
            "Calculator keypad taps every 10 s",
            "sysfs current_now mean -391.3 mA (min -842, max -281); charge counter 4,990,000 -> 4,945,000 (45 mAh, 147.1 mA endpoint). Counter and instantaneous current disagree (~3x); 18 min is too short for a runtime claim.",
            "",
        ],
        [
            "B partial",
            "15:16:11–15:19:18 (3.1 min clean, 18 samples). Power Mode ON (manual Start at 73%). Calculator foreground, keypad taps, Wi-Fi on, timeout 15000 ms; brightness clamped to 135 manual, unplugged. Stopped when the phone was taken for another app.",
            "73% -> 72%",
            "No",
            "Auto power control applied",
            "135",
            "Yes",
            "Calculator keypad taps every 10 s",
            "18 samples; current_now mean -468.8 mA (min -924, max -313); charge counter 3,630,000 -> 3,610,000 (20 mAh, 385.0 mA endpoint). Earlier 13:02–13:36 attempts were disturbed.",
            "",
        ],
        [
            "B full",
            "21:40:53–21:59:15 (18.37 min, 111 samples). Power Mode ON (manual Start at 37%) on the standaloneTest build; Calculator foreground, timeout 15000 ms, brightness clamped to 135 manual, unplugged, Wi-Fi on. Screen held awake by the armed in-app drain logger; no overlay.",
            "37% -> 34%",
            "No",
            "Auto power control applied",
            "135",
            "Yes",
            "Calculator foreground; drain logger wake lock (Run A used keypad taps)",
            "111 samples; current_now mean -461.7 mA (min -1029, max -161); charge counter 1,840,000 -> 1,685,000 (155 mAh, 506.4 mA endpoint). Over ~18.4 min this is 70.4 mA (18.0%) more mean current and 3.4x the charge-counter rate of Run A. Conditions unmatched (37%/3.80 V vs 100%/4.21 V, warmer, evening, continuous wake lock), so no causal savings/loss claim either way; it shows no savings.",
            "",
        ],
        [
            "Result",
            "Short-window comparison only, not a ten-hour proof. Full clean Run B (18.4 min, 37→34%, brightness 135) drew more current than Run A (18.4 min, 100→99%, brightness 220): −461.7 vs −391.3 mA and 155 vs 45 mAh. Conditions were unmatched, so this does not prove Power Mode caused the extra draw; it shows no savings. A full ten-hour matched A/B at the same start level remains Stage 2 work and thresholds stay first guesses.",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
        ],
    ]



# Measured 60-minute matched-length pilot on 22-23 Dec 2026 (not a ten-hour test).
def _pilot_rows():
    return [
        [
            "A 60 min",
            "22 Dec 2026 22:31:04–23:30:57 WAT (first 60 min of an 81.6-min run; 360 rows, 59.9 min). Power Mode OFF, brightness 220 manual, timeout 15000 ms, gated in-app drain logger wake lock, USB with hardware charger disabled via sysfs. Full 81.6-min log in measurements/2026-12-22/drain_A_sys.csv.",
            "34% -> 24%",
            "No",
            "Off (baseline)",
            "220",
            "Yes",
            "Active screen; drain logger wake lock",
            "current_now mean -454.1 mA (median -389.0, min -1138, max -239); charge counter 1,700,000 -> 1,215,000 = 485.0 mAh (485.9 mA endpoint; 10.29 h counter projection). All 360 rows interactive=true, policy=off, active=false, charging=false, Discharging.",
            "",
        ],
        [
            "B 60 min",
            f"23 Dec 2026 09:00:06–09:59:58 WAT (59.9 min, 360 rows). Power Mode ON manual Start; framework battery mock 20% unplugged; physical capacity 14% -> 8%; brightness clamped 220 -> 135 manual, timeout stayed 15000 ms; USB with hardware charger disabled via sysfs; drain logger wake lock.",
            f"14% -> 8%",
            "No",
            "SAVER",
            "135",
            "Yes",
            "Active screen; drain logger wake lock",
            f"current_now mean -290.4 mA (median -239.5, min -868.0, max -190.0); charge counter 700,000 -> 405,000 = 295.0 mAh (295.7 mA endpoint; 16.91 h). All rows active=true, charging=false, interactive=true, Discharging; brightness 135 in every row; CSV policy column `critical` in 87 rows and `saver` in 273 rows. Raw: measurements/2026-12-22/drain_B_sys.csv.",
            "",
        ],
        [
            "Result",
            f"60-minute matched-length pilot only, not ten-hour proof. both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower). Both logged drain measures moved in the same direction: lower mean current draw and a slower charge-counter fall in B, consistent with the brightness clamp (220 → 135) and SAVER policy trimming. That is evidence that the intervention reduced draw under these pilot conditions, but it is not a ten-hour result and not a promise of hours. Starting physical capacity (34% vs 14%) and time of day differed; B also had the App blocker accessibility service bound under the old mandatory Setup 4/4 gate (strict blocking is now optional), while A was a Power Mode OFF baseline; both runs used USB with the hardware charger disabled via sysfs and the same in-app logger. Full ten-hour A/B remains Stage 2 work and thresholds stay first guesses.",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
        ],
    ]


def _ten_hour_rows():
    return [
        [
            "A 10 h",
            "27–28 Dec 2026 20:35:43–06:35:47 WAT (600.07 min, 3,597 rows). Power Mode OFF, v8.0/code 12 standaloneTest APK; brightness 220 manual, timeout 15000 ms, screen held on by drain logger wake lock, hardware charging disabled via sysfs. Reused baseline from measurements/2026-12-27/drain_A_sys.csv.",
            "100% -> 44%",
            "No",
            "Off (baseline)",
            "220",
            "Yes",
            "Active screen; drain logger wake lock",
            "current_now mean -277.9 mA (median -255.0, min -1001, max -192, SD 69.2); charge counter 4,995,000 -> 2,185,000 = 2,810 mAh (281.0 mA endpoint); regression 288.7 mA; projections 17.99 h (current) / 17.80 h (counter). All 3,597 rows policy=off, active=false, interactive=true, Discharging; max gap 11 s, 0 positive-current/counter-rise rows.",
            "",
        ],
        [
            "B 10 h old",
            "27–28 Dec 2026 10:40:37–20:40:39 WAT (600.03 min, 3,597 rows). Old v8.0 policy Run B (preserved; not used for the v8.1 comparison): brightness 220 for 92.7% of the run because the old policy returned to FULL once the 600-min target looked easy.",
            "100% -> 44%",
            "No",
            "FULL/BALANCED/SAVER (old policy)",
            "220 (556 min), 200 (35 min), 135 (9 min)",
            "Yes",
            "Active screen; drain logger wake lock",
            "current_now mean -279.8 mA (median -252.0, min -933, max -141, SD 91.0); charge counter 5,000,000 -> 2,195,000 = 2,805 mAh (280.5 mA endpoint); regression 293.3 mA. Result: no saving (+0.7% mean current, -0.2% counter endpoint); led to the v8.1 PowerPolicy rewrite. Raw log in measurements/2026-12-27/drain_B_sys.csv.",
            "",
        ],
        [
            "B 10 h v8.1",
            "28–29 Dec 2026 23:58:55–09:58:58 WAT (600.05 min, 3,597 rows). Rewritten v8.1/code 13 PowerPolicy Run B (standaloneTest, commit 063c3a95): safe mode, strict off, brightness baseline 220, timeout 15000 ms, screen wake lock, hardware charging disabled via sysfs. Raw log in measurements/2026-12-28/drain_B_sys.csv.",
            "100% -> 53%",
            "No",
            "BALANCED 1558 rows; SAVER 2039 rows",
            "200 for 492.1 min (2,950 rows); 135 for 107.8 min (647 rows)",
            "Yes",
            "Active screen; drain logger wake lock",
            "current_now mean -236.5 mA (median -214.0, min -940, max -145, SD 72.0); charge counter 5,000,000 -> 2,655,000 = 2,345 mAh (234.5 mA endpoint); regression 245.3 mA; projections 21.14 h (current) / 21.32 h (counter). All 3,597 rows active=true, interactive=true, Discharging; max gap 11 s, 0 positive-current/counter-rise rows. Note: SAVER kept brightness at 200 from 80% to 61% until 08:20:02 battery-reset refresh; fixed in v8.2.",
            "",
        ],
        [
            "B 10 h v8.2",
            "29–30 Dec 2026 19:06:38–05:06:41 WAT (600.05 min, 3,596 rows). v8.2/code 14 PowerPolicy Run B (standaloneTest, commits cc234d0 + bb1b57f, CI 52502956414): safe mode, strict off, brightness baseline 220 manual, timeout 15000 ms, screen wake lock, hardware charging disabled via sysfs, framework battery mocked unplugged/Discharging (voltage/temp frozen at 4391000 µV / 354 raw). Phone PIN-locked; session started via standaloneTest TestControlReceiver. Raw log in measurements/2026-12-29/drain_B_sys.csv, SHA-256 d6186369…",
            "100% -> 69%",
            "No",
            "BALANCED 2,278 rows; SAVER 1,318 rows",
            "15 for 1,312 rows; 30 for 2,284 rows",
            "Yes",
            "Active screen; drain logger wake lock",
            "current_now mean -160.7 mA (median -130.0, min -1088, max -76, SD 88.4); charge counter 5,000,000 -> 3,450,000 = 1,550 mAh (155.0 mA endpoint); regression 167.2 mA; projections 31.11 h (current) / 32.26 h (counter) / 29.91 h (regression). All 3,596 rows active=true, charging=false, interactive=true, Discharging; max gap 11 s, 0 positive-current/counter-rise rows. SAVER switched at 80% and brightness dropped 30->15 within ~60 s (v8.1 gap fixed). Host Wi-Fi adb lost 04:51-06:23; session ended via receiver at 67% after CSV finished (69->67 outside CSV).",
            "",
        ],
        [
            "Result 10 h v8.2",
            "Matched 10-hour pair, v8.2: mean current magnitude 160.7 mA B vs 277.9 mA A = 117.2 mA / 42.2% lower; charge-counter endpoint 155.0 vs 281.0 mA = 126.0 mA / 44.8% lower; regression slope 167.2 vs 288.7 mA = 121.6 mA / 42.1% lower; capacity 100→69% vs 100→44%. Projections: +13.12 h (+73.0%) from current, +14.47 h (+81.3%) from counter, +12.59 h (+72.7%) from regression. Supports more than 10 extra projected hours in THIS ONE screen-on wake-lock scenario only; limits: one pair, time of day close but not identical, battery mock froze voltage/temp all run, trimming not isolated, PIN-locked start via receiver. NOT a general guarantee; repeat pairs and real-use/multi-brand tests remain; do not claim 'last 10 hours longer' as a general promise. Earlier v8.1 pair: +3.2–3.5 h projected with SAVER brightness stuck at 200 from 80% to 61%; old-policy pair 27–28 Dec showed no saving.",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
        ],
    ]


drain_rows.append(title_row("MEASURED SHORT RUNS — ITEL A673L / ANDROID 15 — 18 DEC 2026", 10, 28))
for row in _measured_rows():
    drain_rows.append(body_row(row, 78))

drain_rows.append(title_row("MEASURED 60-MINUTE MATCHED-LENGTH PILOT — ITEL A673L / ANDROID 15 — 22–23 DEC 2026", 10, 28))
for row in _pilot_rows():
    drain_rows.append(body_row(row, 78))

drain_rows.append(title_row("MEASURED MATCHED 10-HOUR A/B — ITEL A673L / ANDROID 15 — 27–30 DEC 2026", 10, 28))
for row in _ten_hour_rows():
    drain_rows.append(body_row(row, 78))

# ---------------------------------------------------------------------------
# Sheet 5: Troubleshooting
# ---------------------------------------------------------------------------
trouble_rows: list[tuple[float | None, list[Cell]]] = [
    header_row(["Symptom", "Likely cause", "Fix", "", "", ""], 28),
    body_row(
        [
            "Red screen: unable to load script",
            "The debug app cannot reach Metro.",
            "Run `npm start` in the project folder. Check the phone and laptop are on the same Wi-Fi, or use `adb reverse tcp:8081 tcp:8081`.",
            "",
            "",
            "",
        ],
        46,
    ),
    body_row(
        [
            "`Native module missing` screen",
            "A JS-only bundle was installed, or the APK was installed without the Kotlin module.",
            "Run `node setup.js` again, or `cd android && ./gradlew installDebug`. A JS bundle alone cannot control the phone.",
            "",
            "",
            "",
        ],
        46,
    ),
    body_row(
        [
            "Accessibility toggle is greyed out",
            "Android 13+ blocks restricted settings for sideloaded apps.",
            "Optional strict mode only: App info > three dot menu > Allow restricted settings, then enable Accessibility. Safe mode does not need it.",
            "",
            "",
            "",
        ],
        46,
    ),
    body_row(
        [
            "Apps still open during a session",
            "Strict mode is off (safe default), or accessibility is not bound, the session is not active, or an OEM killed the service. Apps used in the last 30 minutes are supposed to open without a prompt.",
            "Turn on Strict app blocking in Setup/Active, enable Accessibility, and confirm Diagnostics shows blocker_connected and Strict · Active. In safe mode this is expected: safe mode never prompts. On Xiaomi/Oppo/Vivo, allow Autostart and lock the app in recents.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Session dies when the screen is off",
            "Battery optimisation or an OEM manager killed the foreground service.",
            "Allow the battery exemption (Stay awake). Then per brand: Samsung > Battery > Unrestricted; Xiaomi > Autostart; Huawei > App launch > Manage manually.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Brightness does not change",
            "WRITE_SETTINGS is missing, or the phone uses adaptive brightness.",
            "Tap the in-app Fix banner. The controller never makes the screen brighter, so a dark original setting will look unchanged.",
            "",
            "",
            "",
        ],
        46,
    ),
    body_row(
        [
            "Calls or SMS get blocked",
            "The default dialer or SMS app was not detected.",
            "Make sure a default dialer and SMS app are set in Android settings. Record the phone brand and report it; the always-allowed list needs the package.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Cloud stays OFF in Diagnostics",
            "Placeholders in src/config.ts, anonymous sign-ins off, or a wrong key.",
            "Re-run setup with the URL and publishable key. Confirm anonymous sign-ins are enabled. Never use the service_role key in the app.",
            "",
            "",
            "",
        ],
        50,
    ),
    body_row(
        [
            "Sync fails with 401",
            "Expired anonymous session and refresh failed.",
            "The client signs in again automatically. If it persists, clear app data and reopen; check Auth > Anonymous is still ON.",
            "",
            "",
            "",
        ],
        42,
    ),
    body_row(
        [
            "Sync fails with 409",
            "A previous session was left active (app killed).",
            "Expected: the client closes the stale session as abandoned and retries. Confirm in Supabase that no second active row remains.",
            "",
            "",
            "",
        ],
        44,
    ),
    body_row(
        [
            "Duplicate rows after a bad network",
            "A response was lost after the database committed.",
            "Rows use client UUIDs and ignore-duplicate upserts. Duplicates mean an id was generated twice; check that the JS never regenerates ids on retry.",
            "",
            "",
            "",
        ],
        50,
    ),
    body_row(
        [
            "Unused app opens without the Allow prompt",
            "Strict mode is off (safe default), accessibility is off, prompts are paused, Power Mode is not active, the app was used in the last 30 minutes, or the app is on the always-allowed essentials list.",
            "Check Active/Diagnostics: Strict · Active, not paused, accessibility bound. Pick an app not opened in the last 30 minutes. Never block essentials; that is deliberate.",
            "",
            "",
            "",
        ],
        56,
    ),
    body_row(
        [
            "30% auto-start never fires",
            "Watcher not running: release build is locked, notifications/battery exemption missing, or the OEM killed the foreground service. Accessibility is NOT needed for safe mode. If you ended below 30%, suppression is expected until charged above 30%.",
            "On a debug build confirm Setup shows Watcher ON and Licence DEV. Confirm the ongoing notification is present. Check Diagnostics for watcher_start_blocked and boot_received. Charge above 30% to re-arm after a manual End.",
            "",
            "",
            "",
        ],
        64,
    ),
    body_row(
        [
            "Release build is stuck on the paywall",
            "Expected after the 30-day free trial ends: payments are deliberately closed in v8.3 (PAYMENTS_OPEN = false), so the app locks and shows Payments are not open yet until a payment account, live key and final price are set up. Debug/standaloneTest bypass the gate for testing.",
            "Use the debug APK with Metro for functional testing. To retest a release trial, uninstall (clears app data and the trial timestamp, since there is no account) and reinstall. Do not flip PAYMENTS_OPEN or take real money until Kevin chooses the payment account, live key and final price; the website privacy page also still needs owner approval to disclose ads.",
            "",
            "",
            "",
        ],
        64,
    ),
    body_row(
        [
            "Build fails on SDK or Java",
            "SDK 35 / build-tools 35 missing, or Java is older than 17.",
            "Install Android 15 (API 35) and JDK 17. Delete android/.gradle and rebuild. The error names the missing package.",
            "",
            "",
            "",
        ],
        46,
    ),
    body_row(
        [
            "Watcher shows STALE or stops ticking",
            "An OEM battery manager froze or killed the foreground service, or a permission/battery exemption is missing.",
            "Open Keep alive → check Android battery exemption and notifications, follow your brand's steps, then tap Restart watcher. Diagnostics records `watcher_restart_requested`; a fresh tick clears the 3-minute stale check. Multi-brand survival is not yet verified.",
            "",
            "",
            "",
        ],
        62,
    ),
    body_row(
        [
            "Watcher paused after Delete my data",
            "Expected: Delete my data stops the session and watcher, restores display settings, wipes local data and keeps the purchase entitlement.",
            "Tap Restart watcher in Keep alive or start Power Mode manually; auto-start re-arms at 30%. The trial start timestamp and any stored purchase entitlement are deliberately kept so deleting data cannot reset the trial or remove a paid licence.",
            "",
            "",
            "",
        ],
        58,
    ),
    body_row(
        [
            "Emergency End button on the notification",
            "The ongoing session notification includes a translucent/public End action; tapping it ends the session, restores settings, records `session_ended_notification` and refreshes the notification.",
            "If an older build shows no End action, install the latest build. Keep notifications enabled; Do Not Disturb does not remove notification actions.",
            "",
            "",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Crash reports toggle stays OFF",
            "Expected default: crash reporting is opt-in. Turning it on records only crash class names and counts as diagnostic events; stack traces and messages stay on the phone.",
            "Toggle Crash reports (optional) in Diagnostics or Privacy. With cloud sync unconfigured, logs stay on the phone; `Send log` uses the share sheet to export.",
            "",
            "",
            "",
        ],
        56,
    ),
    body_row(
        [
            "Battery drain is worse with Power Mode",
            "The policy is trimming too aggressively and apps restart, the chart polling is too frequent, or a short sample was noisy.",
            "Record it honestly. Tune the policy thresholds from a full Drain log; never hide a bad result. Note that instantaneous `current_now` on the Itel A673L is noisy and disagreed with the slower `charge_counter` in the short 18 Dec runs; a longer run is needed.",
            "",
            "",
            "",
        ],
        60,
    ),
]

# ---------------------------------------------------------------------------
# Sheet 6: Cloud + security
# ---------------------------------------------------------------------------
cloud_rows: list[tuple[float | None, list[Cell]]] = [
    title_row("CLOUD AND SECURITY", 6, 32),
    body_row(
        [
            "Apply the migrations in order. 001 creates tables, constraints, triggers and row level security. 002 revokes the Supabase helper function from the public API and re-checks RLS. 003 removes the six-app cap and widens sessions.allowed_app_count to 0-500 (still just a count, never app names).",
            "",
            "",
            "",
            "",
            "",
        ],
        44,
    ),
    header_row(["#", "Check", "How", "Expected", "Why it matters", ""], 28),
    body_row(
        [
            1,
            "Anonymous sign-in is on",
            "Dashboard > Authentication > Providers > Anonymous.",
            "ON.",
            "Without it no upload can authenticate.",
            "",
        ],
        38,
    ),
    body_row(
        [
            2,
            "RLS on every table",
            "Run the query below in the SQL editor.",
            "Seven rows, all rowsecurity = true.",
            "A table without RLS can leak every user's rows.",
            "",
        ],
        44,
    ),
    body_row(
        [
            3,
            "One active session per device",
            "Try INSERT of a second active session for the same device.",
            "Unique violation on sessions_one_active_per_device.",
            "Stops a killed app from leaving two open sessions.",
            "",
        ],
        44,
    ),
    body_row(
        [
            4,
            "Recent-app count bound (no six-app cap)",
            "Try INSERT with allowed_app_count = 7 (accepted), then 501 (rejected).",
            "7 is accepted; 501 fails the check constraint. Values 0-500 are valid counts.",
            "v8 removed the six-app allow list; the database must still reject impossible counts.",
            "",
        ],
        52,
    ),
    body_row(
        [
            5,
            "Completed needs end_level",
            "Try UPDATE to completed with end_level NULL.",
            "Trigger exception.",
            "Keeps summary data honest.",
            "",
        ],
        38,
    ),
    body_row(
        [
            6,
            "Closed sessions are immutable",
            "Try UPDATE of a completed row back to active.",
            "Trigger exception.",
            "History cannot be rewritten by a client.",
            "",
        ],
        38,
    ),
    body_row(
        [
            7,
            "Source backup is private",
            "As an authenticated user: GET /rest/v1/source_files.",
            "Empty array or permission denied, never file contents.",
            "The backup must not be public.",
            "",
        ],
        42,
    ),
    body_row(
        [
            8,
            "rls_auto_enable is not public",
            "As an authenticated user: POST /rest/v1/rpc/rls_auto_enable.",
            "404 or permission denied.",
            "The safety net must not be callable from the internet.",
            "",
        ],
        42,
    ),
    body_row(
        [
            9,
            "Diagnostics reject data smuggling",
            "POST a diagnostic payload containing package.",
            "Trigger exception.",
            "Enforces counts-only even if a client is modified.",
            "",
        ],
        40,
    ),
    body_row(
        [
            10,
            "Devices are owner-scoped",
            "As user A: SELECT user B's device id.",
            "Empty result.",
            "Row level security isolates installs.",
            "",
        ],
        38,
    ),
    body_row(
        [
            11,
            "Cross-user session is refused",
            "As user A: INSERT a session on user B's device.",
            "RLS violation.",
            "No writing into someone else's history.",
            "",
        ],
        38,
    ),
    body_row(
        [
            12,
            "Retry is idempotent",
            "POST the same session id twice with Prefer: resolution=ignore-duplicates.",
            "One row, no error.",
            "A lost response must not duplicate data.",
            "",
        ],
        42,
    ),
    body_row(
        [
            "Run the script",
            "SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... node supabase/tests/security-checks.mjs",
            "Prints PASS for all 16 checks and exits 0. Passed 16/16 live on 22 Dec 2026 (project anslpcqpsiuzpgyghfxc).",
            "The service role key is only used locally for cleanup; it is never in the app.",
            "",
        ],
        52,
    ),
    body_row(
        [
            "RLS query",
            "select schemaname, tablename, rowsecurity from pg_tables where schemaname='public' order by tablename;",
            "All seven app tables show true.",
            "Keep this query in the release checklist.",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Verify by hand",
            "select id, device_id, status, started_at, ended_at, start_level, end_level, allowed_app_count from sessions order by started_at desc limit 20;",
            "At most one active row per device; completed rows have an end level; allowed_app_count is the recent-app count, never app names.",
            "This is the product's evidence.",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Source backup",
            "SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/backup-source.mjs --label v8",
            "Snapshot and files stored; fingerprints verified on --verify. v8 uploaded and verified 22 Dec 2026.",
            "Recovery if the laptop is lost.",
            "",
        ],
        48,
    ),
]

# ---------------------------------------------------------------------------
# Workbook parts
# ---------------------------------------------------------------------------
sheets = [
    ("Read me", readme_rows, [22, 82, 34, 8, 8, 8], None, None, ["A1:F1"], None),
    ("Setup", setup_rows, [5, 26, 72, 52, 46, 2], "A2", f"A1:F{len(setup_rows)}", [], None),
    ("Test plan", test_rows, [7, 24, 62, 56, 48, 12, 11, 34], "A2", f"A1:H{len(test_rows)}", [], [(f"G2:G{len(test_rows)}", "result")]),
    (
        "Drain log",
        drain_rows,
        [20, 11, 11, 10, 11, 15, 12, 11, 40, 26],
        "A2",
        f"A1:J{len(drain_rows)}",
        [],
        None,
    ),
    ("Troubleshooting", trouble_rows, [34, 44, 78, 2, 2, 2], "A2", f"A1:F{len(trouble_rows)}", [], None),
    ("Cloud + security", cloud_rows, [5, 34, 70, 48, 40, 2], None, None, ["A1:F1"], None),
]

sheet_parts = []
for index, (_name, rows, widths, freeze, autofilter, merges, validations) in enumerate(
    sheets, start=1
):
    sheet_parts.append(
        (
            f"xl/worksheets/sheet{index}.xml",
            sheet_xml(
                rows,
                widths,
                freeze=freeze,
                merges=merges,
                autofilter=autofilter or None,
                validations=validations,
            ),
        )
    )

styles = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><sz val="11"/><color rgb="FF{TEXT}"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF{BG}"/><name val="Calibri"/></font>
    <font><b/><sz val="18"/><color rgb="FF{TEXT}"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF{TEXT}"/><name val="Calibri"/></font>
    <font><sz val="9"/><color rgb="FF{MUTED}"/><name val="Calibri"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF{BG}"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF{LIME}"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF{SURFACE}"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF{SURFACE_2}"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF{LINE}"/></left>
      <right style="thin"><color rgb="FF{LINE}"/></right>
      <top style="thin"><color rgb="FF{LINE}"/></top>
      <bottom style="thin"><color rgb="FF{LINE}"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="top" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="top" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>
"""

content_types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
""" + "".join(
    f'  <Override PartName="/xl/worksheets/sheet{index}.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>\n'
    for index in range(1, len(sheet_parts) + 1)
) + "</Types>"

root_rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>"""

workbook = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    '<sheets>'
    + "".join(
        f'<sheet name="{xml_text(name)}" sheetId="{index}" r:id="rId{index}"/>'
        for index, (name, *_rest) in enumerate(sheets, start=1)
    )
    + "</sheets></workbook>"
)

workbook_rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + "".join(
        f'<Relationship Id="rId{index}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
        f'Target="worksheets/sheet{index}.xml"/>'
        for index in range(1, len(sheet_parts) + 1)
    )
    + f'<Relationship Id="rId{len(sheet_parts) + 1}" '
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" '
    'Target="styles.xml"/>'
    "</Relationships>"
)

now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
core = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>QuickRecharge Power Mode test plan</dc:title>
  <dc:creator>QuickRecharge v7</dc:creator>
  <cp:lastModifiedBy>QuickRecharge v7</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified>
</cp:coreProperties>"""

app = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>QuickRecharge setup</Application>
  <DocSecurity>0</DocSecurity>
  <ScaleCrop>false</ScaleCrop>
  <HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>6</vt:i4></vt:variant></vt:vector></HeadingPairs>
  <TitlesOfParts><vt:vector size="6" baseType="lpstr"><vt:lpstr>Read me</vt:lpstr><vt:lpstr>Setup</vt:lpstr><vt:lpstr>Test plan</vt:lpstr><vt:lpstr>Drain log</vt:lpstr><vt:lpstr>Troubleshooting</vt:lpstr><vt:lpstr>Cloud + security</vt:lpstr></vt:vector></TitlesOfParts>
</Properties>"""


def main() -> None:
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", root_rels)
        archive.writestr("docProps/core.xml", core)
        archive.writestr("docProps/app.xml", app)
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        archive.writestr("xl/styles.xml", styles)
        for part_name, body in sheet_parts:
            archive.writestr(part_name, body)
    size = os.path.getsize(OUT)
    print(f"Wrote {OUT} ({size / 1024:.1f} KiB, {len(sheets)} sheets)")
    for name, rows, *_rest in sheets:
        print(f"  - {name}: {len(rows)} rows")


if __name__ == "__main__":
    main()
