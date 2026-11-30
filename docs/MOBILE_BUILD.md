# Mobile builds (Android & iOS)

The app uses **Expo dev builds** (not Expo Go), because it ships native code: background location, MapLibre, WebRTC, and the Kotlin/Swift motion module.

## One-time setup
1. `npm i -g eas-cli` → `eas login` → in `apps/mobile`: `eas init` (writes the project id; put it in `EAS_PROJECT_ID`).
2. Set `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_MAP_STYLE_URL`, `EXPO_PUBLIC_APP_DOMAIN` (and `EXPO_PUBLIC_REALTIME_URL`) as EAS environment variables.
3. Push: `eas credentials` configures FCM (Android, via a Google service account) and APNs (iOS key).

## Build profiles (`eas.json`)
| Profile | Use | Bundle id |
|---|---|---|
| development | Dev client on your phone (`pnpm --filter @around-you/mobile start`) | `com.aroundyou.app.dev` |
| preview | Internal testers (APK / ad-hoc / TestFlight internal) | `com.aroundyou.app.preview` |
| production | Store builds, auto-increment | `com.aroundyou.app` |

```bash
cd apps/mobile
eas build --profile development --platform android   # install the APK on your phone
eas build --profile preview --platform all
eas build --profile production --platform all && eas submit --profile production
```
Local alternative: `npx expo run:android` (Android Studio) / `npx expo run:ios` (macOS + Xcode).

## Accounts you need
- **Apple Developer Program** — $99/year (organization enrollment needs a D-U-N-S number)
- **Google Play Console** — $25 one-time
- **Expo** — free tier includes a monthly allowance of EAS builds; paid plans add more

## Store review: background location (plan ahead)
- **Google Play:** complete the *Location permissions* declaration, including a short video showing the in-app prominent disclosure (the explanation on `people/sharing` before the system prompt) and the feature that uses it. Declare the foreground service type `location`.
- **Apple:** the purpose strings in `app.config.ts` must match real behaviour. App Review tests "Always" location. Provide a demo account with a circle that has sharing on. Explain the safety use case in the review notes.
- Both: Data Safety (Play) / Privacy Nutrition Labels (App Store) must disclose precise location, contacts (emergency), device IDs, crash data. Use `docs/legal/` as the starting point.

## Deep links
Scheme `aroundyou://`; universal/app links for `https://<APP_DOMAIN>/invite` and `/verify-email`. Host:
- `/.well-known/apple-app-site-association` (`applinks` with your Team ID + bundle id)
- `/.well-known/assetlinks.json` (package + release SHA-256 from `eas credentials`)

Nothing here has been submitted or approved yet.
