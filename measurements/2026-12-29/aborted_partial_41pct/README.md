# Aborted partial Run B — 29 Dec 2026 (NOT A RESULT)

- APK: QuickRecharge v8.2 / versionCode 14 (standaloneTest, CI run 52502956414)
- Start: 11:53:12 WAT at **41%** (wall charger was not connected, so the phone
  could not be topped up to 100% before the run; `drain_skip_topup` override).
- CSV: 1,706 rows, 11:53–16:37 WAT, brightness 15, policy `saver`,
  `charging=false`, active=true, clean discharge.
- Stopped by hand at 23–24% after ~4 h 44 min because at the observed drain
  rate (~178 mA average, 200–240 mA in the last hour) the app's 5% low-battery
  stop would arrive ~15–45 min before the 10-hour mark. The host orchestrator
  was stopped and the session ended cleanly via the standaloneTest receiver;
  phone settings were restored (brightness 32, mode 0, timeout 15000,
  lock timeout null, stay_on 0, airplane 0, charger-disable node 0, battery
  mock reset, screen asleep).
- This partial run is kept only as an operational record. It is **not** a
  valid 10-hour result and must not be cited as evidence.
- Next: recharge to 100% with the phone idle, then run a fresh matched 10-hour
  Run B against the valid 27 Dec Run A baseline (`measurements/2026-12-27/`).
