# Writing a camera adapter

1. **Confirm an authorized method** in the manufacturer's official docs (OAuth/SDK/partner API, or ONVIF/RTSP in the device's own settings). If none exists, add the brand to the registry as `pending_partnership` and stop.
2. Add/update the brand in `packages/camera-engine/src/registry.ts`, including requirements and a docs URL. Keep the status honest: `implemented_untested` until tested on hardware.
3. Implement `CameraAdapter` (`adapter.ts`):
   ```ts
   class AcmeAdapter implements CameraAdapter {
     readonly brandId = "acme"; readonly method = "official_oauth" as const;
     async getProfile() { return profile(["live_view", "motion_events"], ["webrtc"]); } // only what the API proves
     async startLive({ offerSdp }) { /* call vendor API; return { protocol, payload, expiresAt } */ }
   }
   ```
4. Map vendor capabilities **conservatively**. If the API doesn't say a device has audio, don't add `two_way_audio`.
5. Store vendor tokens only through `encryptField` in `camera_connections.secrets_enc`. Never log them (`redactUrl`).
6. Use official OAuth consent screens only. Never build a form that collects the vendor password.
7. Tests: add cases to `camera-engine.test.ts` with a fake `fetch` (see the Nest tests). Add a hardware row to `docs/checklists/CAMERA_TEST_CHECKLIST.md`.
8. Flip to `supported` only after the hardware checklist passes. Note the model and firmware in `camera_models`.
