import { View } from "react-native";
/** Browser preview only — live view runs in the native app. */
export const RTCPeerConnection = globalThis.RTCPeerConnection as unknown as typeof import("react-native-webrtc").RTCPeerConnection;
export type MediaStream = { toURL(): string };
export function RTCView(_: { streamURL: string; style?: object; objectFit?: string; accessibilityLabel?: string }) { return <View />; }
