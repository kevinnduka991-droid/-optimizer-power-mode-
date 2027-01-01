# Invalid attempt 5 — A1, 1 Jan 2027 11:31:50 → 13:01:43 WAT (not evidence)

Fresh deferred-start standaloneTest APK (CI `52964500376`, SHA-256
`f9d83bd9…`) armed as A1 while on the wall charger at **96%**. The wall
charger was unplugged and the logger started cleanly at **11:31:50 WAT** at
**96% unplugged** (mode=off, watcher paused).

The first **9 rows** were clean: 11:31:50–11:37:50 WAT, 96→95%, plugged=0,
`charging=false`, Discharging, brightness 32 / mode 0 / timeout 15000,
`active=false`, `auto_started=false`.

At **11:38:23 WAT** the phone's USB event log shows `USB_STATE=CONNECTED`
(disconnected 11:38:43, reconnected 11:38:44) — it was physically plugged
into the laptop USB. USB tethering (`RNDIS`) also came up on the phone
(`usb0 192.168.103.199/24`). The first charging row was **11:38:30 WAT**
(plugged=2, `charging=true`, status Charging, 95%). USB charging continued for
the rest of the attempt (168 charging rows, 11:38:30–13:01:43 WAT).

On the 13:00 WAT review the charging segment was found, A1 was stopped via USB
adb at **13:01:43 WAT** (`tools/daily_ab.sh stop A1`), files were pulled, and
the validator rejected it:

- `168 charging row(s): mid-run charging; repeat the day`
- `duration 1.50 h < 23 h and end cap 95% > 10%`

Totals: 177 rows (9 non-charging + 168 charging), 1.4982 h, 96→95%,
charge counter 4,800,000 → 4,740,000 µAh, screen-on 1.4953 h, 0 unlocks,
0 active/auto rows. Not daily-use evidence; archived here and excluded.

Operational note: the host Wi-Fi hotspot profile `空所 ` had a new UUID and
the laptop's permanent Wi-Fi MAC (`70:bc:10:7c:af:ca`) had ended up in the
phone hotspot's blocked-client list, so host Wi-Fi could not associate; the
host had been reaching TCP adb via the phone's USB tethering route instead.
The hotspot profile was fixed (correct UUID, autoconnect, static
192.168.113.49/24, gateway 192.168.113.118, cloned MAC `02:5a:11:22:33:44`)
and host Wi-Fi ping + internet via `wlp1s0` verified. Host-side watcher
scripts had their stale hotspot UUID updated. The actual invalidation cause
was the physical USB plug at 11:38, not the host link.

Files: `daily_A1_sys.csv`, `daily_A1_meta.txt`, `daily_A1_stop.txt`,
`daily_A1_validate.json`, `daily_A1_host_start.txt`, `watcher.log`,
`watcher_status.txt`, `a1_arm.log`.
