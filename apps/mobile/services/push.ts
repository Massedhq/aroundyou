import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async (n) => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: n.request.content.data?.priority === "critical", shouldSetBadge: true,
  }),
});

/** Android channels match server DeliveryPlan.channel. Emergency bypasses DND only if the user allows it in system settings. */
export async function ensureChannels() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("emergency", { name: "Emergency alerts", importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 500, 250, 500, 250, 500], lightColor: "#FF5A4E", bypassDnd: true, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC });
  await Notifications.setNotificationChannelAsync("alerts", { name: "Doorbell & security", importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 300, 200, 300] });
  await Notifications.setNotificationChannelAsync("activity", { name: "Arrivals, cameras & activity", importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationChannelAsync("updates", { name: "Road & storage updates", importance: Notifications.AndroidImportance.LOW });
}

export async function registerForPush(): Promise<"granted" | "denied" | "unsupported"> {
  if (!Device.isDevice) return "unsupported"; // simulators can't receive push
  await ensureChannels();
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return "denied";
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } })?.eas?.projectId;
  if (!projectId) return "unsupported";
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await api.post("/api/devices/push-token", { pushToken: token, osVersion: String(Device.osVersion ?? ""), appVersion: Constants.expoConfig?.version });
  return "granted";
}
