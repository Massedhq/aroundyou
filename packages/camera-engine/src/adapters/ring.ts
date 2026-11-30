import type { CameraAdapter, LiveSession } from "../adapter";
import { profile } from "../adapter";

/**
 * Ring Partner API — SCAFFOLD ONLY.
 * Ring's official API requires Around You to be an approved, certified
 * Ring Appstore developer, and the customer to have a compatible Ring
 * subscription. Until approval, this adapter refuses to operate so the
 * UI shows "pending" instead of pretending to connect.
 */
export class RingAdapter implements CameraAdapter {
  readonly brandId = "ring";
  readonly method = "official_oauth" as const;
  constructor(private enabled = process.env.RING_PARTNER_API_ENABLED === "true") {}
  async getProfile() {
    return profile([], []);
  }
  async startLive(): Promise<LiveSession> {
    throw new Error(
      this.enabled
        ? "Ring Partner API endpoints not yet implemented — implement from developer docs after approval"
        : "Ring integration pending developer approval",
    );
  }
}
