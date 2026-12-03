# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
    npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project  

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

## Over-the-air updates

From 3.0.4 the app checks Expo's update service (EAS Update) each time it starts and loads the newest update for its channel on the next launch.

**What an update can ship:** JavaScript and TypeScript changes, styles, images and other assets bundled with the JS: most screen and logic fixes.

**What still needs a store build:** anything native. That covers new or upgraded native packages, permissions, `app.json` changes that affect native config, the iOS Share Extension, icons and splash screens, and Expo SDK or React Native upgrades.

**Runtime version rule:** `runtimeVersion` uses the `appVersion` policy, so an update only reaches builds with the same app version (`expo.version` in `app.json`, now 3.0.4). After changing anything native, bump the version and ship a store build. Updates published for the old version keep going only to phones still on it. The version is also written into the native config (`ios/Stacks/Supporting/Expo.plist` `EXUpdatesRuntimeVersion` and `android/app/src/main/res/values/strings.xml` `expo_runtime_version`), so update those two when you bump it.

**Channels:** store builds ask for the `production` channel (set in `Expo.plist` and `AndroidManifest.xml`). `eas.json` also defines `preview` and `development`.

**Publish:**

```sh
eas login                     # once, with the betterstacks Expo account
eas update --channel production --message "Workspace picker scrolls"
```

Publish to `preview` first when you can, and test on an internal build. If an update crashes at launch, expo-updates falls back to the previous working update on that phone. To pull a bad update for everyone, run `eas update:republish` with an earlier group, or publish a fix.
