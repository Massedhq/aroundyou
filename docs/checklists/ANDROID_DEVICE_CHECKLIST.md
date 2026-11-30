# Android real-device checklist
Device: ______ Android version: ______ Build profile: ______ Date: ______ Tester: ______

## Install & auth
- [ ] Dev build installs; splash shows midnight background + logo; no crash on launch
- [ ] Register → verification email received (or console in dev) → verify link opens the app/web
- [ ] Login; kill app; reopen → still signed in (Keystore)
- [ ] Wrong password ×5 → lockout message; MFA setup works with Google Authenticator
## Permissions
- [ ] Onboarding explains location before the system prompt; denying keeps the app usable
- [ ] Sharing screen: prominent disclosure → "Allow all the time" flow opens Settings correctly
- [ ] Notification permission prompt (Android 13+); channels appear in system settings (Emergency/Alerts/Activity/Updates)
- [ ] Physical activity permission requested only when needed
## Background location
- [ ] Persistent "Sharing your location" notification appears while sharing; disappears when paused
- [ ] Screen off 30 min walking → circle member sees updates (note interval: ____)
- [ ] Drive 15 min → motion=driving, speed within ±5 mph of the car's speedometer; trip recorded
- [ ] Airplane mode 10 min while moving → reconnect → points backfill (queue flush)
- [ ] Reboot phone → does tracking resume? (record result; expected: resumes after app opens)
- [ ] Force stop app → member shows "Last known" (no false "Live")
- [ ] Battery saver on → note behaviour; Samsung/Xiaomi "sleeping apps" → note behaviour
- [ ] Battery drain over 8 h of sharing: ____% (target < 8%)
## Geofences & notifications
- [ ] Arrive/leave a 150 m place → member gets push within ___ s; no flapping at the edge
- [ ] Mute a person → their arrivals stop; SOS still arrives
## Drive
- [ ] Route with avoid tolls/highways; voice guidance speaks; off-route → "Recalculating"
- [ ] Report while moving > 10 mph → no note field; passenger mode enables note
## Cameras
- [ ] Live view of a Home Bridge camera on Wi-Fi and on cellular (note P2P success)
## Safety
- [ ] SOS: 5 s countdown, strong vibration, Cancel works; Send → circle push with location; "Call 911" opens dialer (do not complete the call)
- [ ] TalkBack: every button announces a label; SOS countdown announced
- [ ] Font size at max: no clipped text on Home, People, SOS
