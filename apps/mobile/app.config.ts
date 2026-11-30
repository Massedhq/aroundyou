import type { ExpoConfig } from "expo/config";

const IS_DEV = process.env.APP_VARIANT === "development";
const IS_PREVIEW = process.env.APP_VARIANT === "preview";
const bundleId = IS_DEV ? "com.aroundyou.app.dev" : IS_PREVIEW ? "com.aroundyou.app.preview" : "com.aroundyou.app";
const domain = process.env.EXPO_PUBLIC_APP_DOMAIN ?? "aroundyou.example";

const config: ExpoConfig = {
  name: IS_DEV ? "Around You (Dev)" : "Around You",
  slug: "around-you",
  scheme: "aroundyou",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#101820",
  ios: {
    bundleIdentifier: bundleId,
    supportsTablet: true,
    associatedDomains: [`applinks:${domain}`],
    infoPlist: {
      NSLocationWhenInUseUsageDescription: "Around You uses your location for navigation and to show your position on the map.",
      NSLocationAlwaysAndWhenInUseUsageDescription: "If you choose to share your location with your circle, Around You updates it in the background — even when the app is closed — so your family can see you arrived safely. You can pause sharing at any time.",
      NSMotionUsageDescription: "Around You uses motion data to tell driving from walking (saving battery) and, if you turn it on, to detect a possible crash.",
      NSLocalNetworkUsageDescription: "Around You looks for cameras on your home Wi-Fi so you can connect cameras you already own.",
      NSBonjourServices: ["_onvif._tcp", "_rtsp._tcp"],
      NSCameraUsageDescription: "Used to scan camera and Home Bridge QR codes.",
      NSMicrophoneUsageDescription: "Used for two-way talk on cameras that support it.",
      NSFaceIDUsageDescription: "Use Face ID to unlock Around You.",
      UIBackgroundModes: ["location", "fetch", "remote-notification"],
      ITSAppUsesNonExemptEncryption: false,
    },
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
      ],
    },
  },
  android: {
    package: bundleId,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#101820" },
    permissions: [
      "ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_BACKGROUND_LOCATION",
      "FOREGROUND_SERVICE", "FOREGROUND_SERVICE_LOCATION", "ACTIVITY_RECOGNITION",
      "POST_NOTIFICATIONS", "RECEIVE_BOOT_COMPLETED", "VIBRATE", "USE_BIOMETRIC",
      "ACCESS_WIFI_STATE", "CHANGE_WIFI_MULTICAST_STATE", "CAMERA", "RECORD_AUDIO",
    ],
    blockedPermissions: ["android.permission.READ_PHONE_STATE"],
    intentFilters: [{ action: "VIEW", autoVerify: true, data: [{ scheme: "https", host: domain, pathPrefix: "/invite" }, { scheme: "https", host: domain, pathPrefix: "/verify-email" }], category: ["BROWSABLE", "DEFAULT"] }],
  },
  plugins: [
    "expo-router",
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 220, resizeMode: "contain", backgroundColor: "#101820" }],
    "expo-secure-store",
    "expo-local-authentication",
    ["expo-location", {
      isAndroidBackgroundLocationEnabled: true,
      isAndroidForegroundServiceEnabled: true,
      isIosBackgroundLocationEnabled: true,
      locationAlwaysAndWhenInUsePermission: "If you choose to share your location with your circle, Around You updates it in the background so your family can see you arrived safely. You can pause sharing at any time.",
    }],
    ["expo-notifications", { color: "#D8F46A" }],
    ["expo-build-properties", { android: { minSdkVersion: 26 }, ios: { deploymentTarget: "16.4" } }],
    "@maplibre/maplibre-react-native",
    "@config-plugins/react-native-webrtc",
  ],
  web: { bundler: "metro", output: "single", favicon: "./assets/icon.png" },
  experiments: { typedRoutes: true },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000",
    realtimeUrl: process.env.EXPO_PUBLIC_REALTIME_URL ?? null,
    mapStyleUrl: process.env.EXPO_PUBLIC_MAP_STYLE_URL ?? null,
    eas: { projectId: process.env.EAS_PROJECT_ID },
  },
};
export default config;
