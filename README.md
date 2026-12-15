# Stacks for iOS and Android

Stacks saves anything from your phone (links, articles, videos, notes, files) and brings it back when it matters. This repository is the source of the Stacks mobile app.

- **Recall** resurfaces past saves so they come back when they are relevant.
- **Search** finds anything you saved, across your library.
- **Ask** answers questions from your own saves, with citations.
- **Share-sheet saving**: send a link or file to Stacks from any app.

Get the app:

- iOS: [App Store](https://apps.apple.com/us/app/stacks-save-and-share-links/id1602044877)
- Android: [Google Play](https://play.google.com/store/apps/details?id=com.betterstacks)
- Web: [app.betterstacks.com](https://app.betterstacks.com)

The code is public so anyone can read how the app is built. It is source-available, not open source: see [License](#license).

## Tech stack

- [Expo](https://expo.dev) SDK 58 with React Native 0.88 (New Architecture enabled)
- [expo-router](https://docs.expo.dev/router/introduction/) for file-based routing, with typed routes
- Apollo Client against the Stacks GraphQL API (`https://api.betterstacks.com/graphql`)
- Sign in with Apple, Google or email against the Stacks API; Firebase Cloud Messaging for push notifications
- `expo-share-intent` and a native iOS Share Extension for saving from other apps
- `expo-updates` (EAS Update) for over-the-air JavaScript fixes
- Jest (`jest-expo` preset) for unit tests

The `ios/` and `android/` native projects are committed and are the source of truth for native configuration.

## Project layout

| Path | What it holds |
|---|---|
| `app/` | Screens and routes (expo-router). `app/dashboard/` is the main tab bar: Home, Recall, Ask (`ai.tsx`), Library and You (`profile.tsx`), plus Search and collection screens opened from those tabs. Other routes cover onboarding (`index.tsx`), `signin`, `signup`, a save's detail (`save/[id]`), the page editor (`page/[id]`) and the in-app browser (`web-view`). |
| `components/` | UI components, grouped by feature (`recall/`, `save/`, `saves/`, `library/`, `home/`, `dashboard/` and others). |
| `lib/` | App logic with no UI: the GraphQL client and queries (`apollo/`, `api/`), Ask streaming and citations (`ask/`), Recall (`recall/`), library model (`library/`), saving, plans and push notifications. Unit tests live in `lib/__tests__/`. |
| `hooks/` | React hooks for sign-in, share intents, pagination and plan status. |
| `constants/stacksTheme.ts` | Design tokens (colors, type, spacing, radii) shared by the redesigned screens through `useStacksTheme()`. |
| `patches/` | `patch-package` patches applied on install (currently `react-native-modal`). |
| `ios/` | Xcode project, including the `ShareExtension` target and the Xcode Cloud script in `ios/ci_scripts/`. |
| `android/` | Gradle project. |
| `assets/` | Images, icons and fonts. |

## Run it locally

You need Node.js and npm, Xcode with CocoaPods for iOS, and Android Studio with an Android SDK for Android. The app talks to the production Stacks API, so you need a Stacks account to sign in; you can create one at [app.betterstacks.com](https://app.betterstacks.com).

```sh
npm ci                 # installs dependencies and applies patches/
npx expo run:ios       # builds and runs on the iOS simulator (installs pods on first run)
npx expo run:android   # builds and runs on an Android emulator or connected device
```

These build a development client from the committed native projects. Expo Go is not supported, because the app uses native modules that Expo Go does not include.

## Tests and type checks

```sh
npx jest               # unit tests (npm test runs Jest in watch mode)
npx tsc --noEmit       # TypeScript check
```

The TypeScript check currently reports some known errors in older screens; new code should not add to them.

## Releases

Store builds and over-the-air updates are published by BetterStacks. This section documents how that works.

**Store builds.** iOS builds run on Xcode Cloud; `ios/ci_scripts/ci_post_clone.sh` installs npm and CocoaPods dependencies and sets the build number. Android release bundles are built with Gradle (`cd android && ./gradlew bundleRelease`) and signed with an upload key read from `STACKS_UPLOAD_*` properties in `~/.gradle/gradle.properties`, which are never committed.

**Over-the-air updates.** JavaScript-only fixes ship as EAS Update on the `production` channel. Store builds request that channel (set in `app.json`, `ios/Stacks/Supporting/Expo.plist` and `android/app/src/main/AndroidManifest.xml`), check for an update on every launch and apply it on the next launch. `eas.json` also defines `preview` and `development` channels.

```sh
eas update --channel production --message "Describe the fix"
```

An update can change JavaScript, TypeScript, styles and bundled assets. Anything native needs a new store build: new or upgraded native packages, permissions, native config in `app.json`, the iOS Share Extension, icons and splash screens, and Expo SDK or React Native upgrades.

**Runtime version.** `runtimeVersion` in `app.json` is a fixed string pinned to the app version (currently `"4.0.0"`). An update only reaches builds with the same runtime version. When a release changes anything native, bump the app version and the runtime version together, then ship a store build. The value is also written into the native projects, so update all of these:

- `app.json`: `expo.version` and `expo.runtimeVersion`
- `ios/Stacks/Supporting/Expo.plist`: `EXUpdatesRuntimeVersion`
- `ios/Stacks/Info.plist`: `CFBundleShortVersionString` (the app target reads its version from here)
- `ios/Stacks.xcodeproj/project.pbxproj`: `MARKETING_VERSION` for the `ShareExtension` target (Debug and Release), which must match the app's version
- `android/app/src/main/res/values/strings.xml`: `expo_runtime_version`
- `android/app/build.gradle`: `versionName`, and increase `versionCode`

Updates published for an older runtime version keep reaching only the phones still on that build. If an update crashes at launch, `expo-updates` falls back to the previous working update on that phone.

## Contributing and security

Bug reports are welcome; pull requests are not accepted. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

Stacks for iOS and Android is source-available under the [PolyForm Strict License 1.0.0](LICENSE). You may read and study the code and run it for noncommercial purposes. You may not modify it, redistribute it or use it commercially.

"Stacks" and the Stacks logo are trademarks of BetterStacks.

Copyright (c) 2021–2026 BetterStacks.
