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
    body_row(["Test plan and setup guide", Cell("v7", 5), "", "", "", ""], 22),
    body_row(
        [
            "The goal",
            "Keep an Android phone alive for as long as possible, aiming at a five hour target, while the phone stays usable: calls, messages, the keyboard and the home screen keep working. Apps that are not on the six app list are sent home.",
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
            "No app can guarantee five hours. The product promise is: make the battery last measurably longer, and steer towards the target. Publish measured results only, never a promised number of hours.",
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
            "The eight on-phone tests. Each has exact steps, a pass line and what failure looks like.",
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
            "Two pre-filled five hour logs: one with Power Mode, one without. This is where the measured claim comes from.",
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
            "How to apply the database migrations, run the 12 security checks, and verify the data by hand.",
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
            "In the Supabase SQL editor, paste `supabase/migrations/001_schema.sql`, run it, then paste `002_security_hardening.sql` and run it. Order matters.",
            "Both migrations finish without error. Seven tables exist.",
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
            "Open Optimizer. Turn on the four accesses: App blocker (required), Screen control, Stay awake, Session status.",
            "All four are ON. The Diagnostics screen agrees.",
            "See Troubleshooting. On some phones Accessibility needs Allow restricted settings first.",
            "",
        ],
        58,
    ),
    body_row(
        [
            10,
            "Pick apps and start",
            "Pick at most six apps. Press Start Power Mode.",
            "The active screen appears, the notification appears, and opening an unlisted app goes home.",
            "Check that the blocker service is enabled: `adb shell settings get secure enabled_accessibility_services`.",
            "",
        ],
        58,
    ),
    body_row(
        [
            11,
            "Reset between runs",
            "End Power Mode (restores settings). To clear app data: `adb shell pm clear com.optimizer`.",
            "Setup screen returns, with your original brightness and timeout restored.",
            "If brightness stayed dim, reopen the app once: startup recovery restores it.",
            "",
        ],
        58,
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
            "Six app blocker",
            "1. Start Power Mode with three apps selected (for example Maps, WhatsApp, Music). 2. Open each selected app. 3. Open an app that is NOT selected. 4. Press Home. 5. Open Settings and the keyboard in a text field.",
            "Selected apps open normally. The unselected app returns to the home screen within about one second. Home, Settings and the keyboard still work. Blocked count increases by one per blocked launch.",
            "Unselected app stays open; selected app is blocked; home screen is blocked; keyboard disappears; phone becomes unusable.",
            "Must pass",
            "",
            "",
        ],
        110,
    ),
    body_row(
        [
            "T2",
            "Six app limit",
            "1. Select six apps. 2. Try to select a seventh. 3. Deselect one, then select the new one.",
            "The seventh selection is refused with a clear message, in the UI and in the native whitelist (count stays 6). After removing one, the swap works.",
            "Seven apps are accepted; the count shows 7; the app starts a session with 7. The database also accepts allowed_app_count=7.",
            "Must pass",
            "",
            "",
        ],
        92,
    ),
    body_row(
        [
            "T3",
            "Calls, messages and keyboard",
            "During an active session: 1. Make a call from the dialer and receive one. 2. Open the default SMS app and type. 3. Open the keyboard in a selected app. 4. Open the notification shade and quick settings.",
            "Calls connect both ways, SMS opens, the keyboard appears, the shade opens. None of them is treated as a blocked app.",
            "The dialer or SMS app is sent home; the keyboard is blocked; answering a call is impossible.",
            "Must pass",
            "",
            "",
        ],
        104,
    ),
    body_row(
        [
            "T4",
            "Screen control and restore",
            "1. Note your normal brightness and screen timeout. 2. Start at a battery level where the policy says BALANCED or lower. 3. Watch the brightness and timeout in the active screen. 4. End the session.",
            "Brightness is never brighter than your original, timeout is never longer, and both return exactly after End. The policy reason is readable.",
            "The screen becomes brighter, the timeout gets longer, or your settings are not restored after End.",
            "Must pass",
            "",
            "",
        ],
        96,
    ),
    body_row(
        [
            "T5",
            "Power policy thresholds",
            "1. Let the battery fall below 45%, then 20%, then 8% (or use a test phone over a day). 2. Read the level on the active screen at each step. 3. Plug in the charger during a session, then unplug.",
            "Levels move FULL > BALANCED > SAVER > CRITICAL as battery falls. Below 20% background trimming starts. Charging pauses control and restores settings; unplugging resumes.",
            "The level never changes; brightness changes randomly; trimming kills a selected app; charging leaves the screen dim.",
            "Must pass",
            "",
            "",
        ],
        104,
    ),
    body_row(
        [
            "T6",
            "Diagnostics and send log",
            "1. Cause a block and a settings change. 2. Open Diagnostics. 3. Look for event names and counts. 4. Turn on airplane mode, press Send log, then turn the network back on. 5. Check the queue clears.",
            "Events are readable (blocked, session_started, sync_flushed). No app names, text or screen content appear. Offline send is queued and uploads later. Sending twice does not duplicate rows.",
            "The log is empty; it contains package names; the queue never drains; duplicate diagnostic rows appear.",
            "Must pass",
            "",
            "",
        ],
        104,
    ),
    body_row(
        [
            "T7",
            "Session summary and cloud rows",
            "1. Run a session for at least five minutes. 2. End it. 3. Read the summary card. 4. In Supabase, open sessions and battery_samples for your device.",
            "Summary shows duration, start and end level, allowed and blocked counts. Exactly one session row is completed, end_level is set, and battery samples exist. No second active session remains.",
            "No row appears; two active sessions for one device; end_level is null; samples are missing; the client retries forever.",
            "Must pass",
            "",
            "",
        ],
        110,
    ),
    body_row(
        [
            "T8",
            "Five hour drain comparison",
            "Run the Drain log twice on the same phone and similar use: Run A with Power Mode, Run B without. Use the same starting level (80% is convenient) and the same apps/activities. Do not charge during either run.",
            "Run A lasts measurably longer than Run B, and both logs are complete. Record the real difference; do not round in your favour. If Run A is not longer, that is the finding.",
            "One log is incomplete, the phone charged mid-run, usage was different, or only the best run is reported.",
            "Release gate",
            "",
            "",
        ],
        118,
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
for run, label in (("A", "A - Power Mode ON"), ("B", "B - Power Mode OFF")):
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
    for minute in range(0, 301, 10):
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
            "Start both runs at the same battery level, at the same time of day, with the same apps and the same screen-on pattern. A comparison is only honest if the only difference is Power Mode.",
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
            "App info > three dot menu > Allow restricted settings, then enable Accessibility. The app cannot do this step for you.",
            "",
            "",
            "",
        ],
        46,
    ),
    body_row(
        [
            "Apps still open during a session",
            "Blocker service is not enabled, or an OEM killed it.",
            "Diagnostics should show blocker_connected. Re-enable Accessibility. On Xiaomi/Oppo/Vivo, allow Autostart and lock the app in recents.",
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
            "`7 apps` accepted somewhere",
            "A new code path bypassed one of the three guards.",
            "The UI, the Kotlin Store and the Postgres check must all reject 7. Run T2 and the security script; fix the layer that accepted it.",
            "",
            "",
            "",
        ],
        46,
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
            "Battery drain is worse with Power Mode",
            "The policy is trimming too aggressively and apps restart, or the chart polling is too frequent.",
            "Record it honestly. Tune the policy thresholds from the Drain log; never hide a bad result.",
            "",
            "",
            "",
        ],
        42,
    ),
]

# ---------------------------------------------------------------------------
# Sheet 6: Cloud + security
# ---------------------------------------------------------------------------
cloud_rows: list[tuple[float | None, list[Cell]]] = [
    title_row("CLOUD AND SECURITY", 6, 32),
    body_row(
        [
            "Apply the migrations in order. 001 creates tables, constraints, triggers and row level security. 002 revokes the Supabase helper function from the public API and re-checks RLS.",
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
            "Six app limit in the database",
            "Try INSERT with allowed_app_count = 7.",
            "Check constraint violation.",
            "The UI can be bypassed; Postgres cannot.",
            "",
        ],
        40,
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
            "Prints PASS for each check and exits 0.",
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
            "At most one active row per device; completed rows have an end level.",
            "This is the product's evidence.",
            "",
        ],
        52,
    ),
    body_row(
        [
            "Source backup",
            "SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/backup-source.mjs --label v7",
            "Snapshot and files stored; fingerprints verified on --verify.",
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
    ("Setup", setup_rows, [5, 26, 72, 52, 46, 2], "A2", "A1:F12", [], None),
    ("Test plan", test_rows, [7, 24, 62, 56, 48, 12, 11, 34], "A2", "A1:H9", [], [("G2:G9", "result")]),
    (
        "Drain log",
        drain_rows,
        [20, 11, 11, 10, 11, 15, 12, 11, 40, 26],
        "A2",
        "A1:J66",
        [],
        None,
    ),
    ("Troubleshooting", trouble_rows, [34, 44, 78, 2, 2, 2], "A2", "A1:F15", [], None),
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
  <dc:title>Optimizer Power Mode test plan</dc:title>
  <dc:creator>Optimizer v7</dc:creator>
  <cp:lastModifiedBy>Optimizer v7</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified>
</cp:coreProperties>"""

app = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Optimizer setup</Application>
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
