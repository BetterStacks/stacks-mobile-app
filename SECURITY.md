# Security

## Reporting a vulnerability

Please report security vulnerabilities privately by email to **security@betterstacks.com**. Do not open a public GitHub issue, pull request or discussion for a security problem.

Include what you found, the steps to reproduce it, and the impact you expect. We will acknowledge your report and keep you informed while we investigate and fix it. Please give us a reasonable chance to fix the problem before you disclose it publicly.

This covers the Stacks mobile app in this repository and the Stacks services it talks to.

## Firebase configuration files are not secrets

The repository includes Firebase client configuration:

- `google-services.json` and `android/app/google-services.json`
- `ios/Stacks/GoogleService-Info.plist`
- `firebase/firebaseConfig.js`

These files identify the app to Firebase and Google services. They ship inside every copy of the app and are public by design; the API keys in them are not credentials. Access to user data is enforced by Firebase Authentication and the Stacks API on the server, not by keeping these values hidden. Reports that only point out these files will be closed.

Signing keys, store credentials and other real secrets are kept out of the repository. The only keystore committed is `android/app/debug.keystore`, the standard React Native debug key, which is used for local debug builds only.
