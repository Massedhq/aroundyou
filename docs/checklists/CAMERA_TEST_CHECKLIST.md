# Physical camera test checklist
Brand/model: ______ Firmware: ______ Method: ONVIF / RTSP / NVR / official API · Bridge host: ______

- [ ] Camera appears in `discover` (ONVIF) — or N/A
- [ ] Added in app with local credentials; wrong password shows a clear error (lastError)
- [ ] Bridge verifies: capabilities reported = ______ (compare with the spec sheet; nothing extra)
- [ ] Status online; unplug camera → "Camera offline" notification within ~2 min; replug → online
- [ ] Recording: 5-min MP4 segments written; playable in VLC; CPU usage ____%
- [ ] Retention: set RETENTION_DAYS=1 → old segments deleted; storage report updates
- [ ] Live view on LAN: first frame in ____ s; on cellular: ____ s / failed (needs TURN?)
- [ ] PTZ (if verified): moves; not shown when unsupported
- [ ] Audio present only if the stream has audio
- [ ] Privacy mode blocks live view for owner and sharees
- [ ] Shared viewer can watch but can't change settings; revoke removes access immediately
- [ ] Credentials never appear in bridge logs (search logs for the password)
Result: ☐ mark model "supported" in camera_models ☐ issues filed: ______
