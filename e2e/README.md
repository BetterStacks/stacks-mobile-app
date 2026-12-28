# End-to-end tests (Maestro)

These flows open and use every screen of the app on a simulator, so a broken screen is caught before
a store build or an `eas update`. They only open and dismiss things: nothing is saved, edited or
deleted in the account. The run signs in as the demo account (Maya Rao, demo@betterstacks.com).
Never use a real person's account.

| Flow | What it covers |
|---|---|
| `01-home` | Home: greeting, search and avatar buttons, Ask box, Came in lately, See all (All links) |
| `02-recall` | Recall tab: cards or the empty state, no error |
| `03-ask` | Ask tab: suggestions, Recent chats, an old chat with sources, New chat, Classic Ask |
| `04-library` | Library: All / Inbox / Favourites / Files / Pages, kind chips, sort sheet, filter sheet |
| `05-workspace-switcher` | Library's workspace sheet: switch to All Workspaces and back |
| `06-collections` | Collections shortcut > Collections list > a collection > back |
| `07-quick-notes-and-links` | Quick notes and Quick links lists |
| `08-search` | Search from Home: type a query, results, clear, back |
| `09-open-link-save` | A link: viewer > save detail > reminder sheet > More menu > back |
| `10-open-pin-page-note` | A pin (Pinterest collection), a page (Library > Pages), the quick note editor |
| `11-add-sheet` | The + sheet: link and note modes, dismiss, New collection |
| `12-you` | You (settings): account, plan, switches, Logout and Delete Account present |
| `13-every-route` | Every route in `app/` by deep link (`betterstacks://<route>`) |

## Before every store build and every `eas update`

1. Boot an iOS simulator with the app installed and signed in (see Prerequisites).
2. Start Metro from this checkout (`npx expo start`), or install a Release build
   (`npx expo run:ios --configuration Release`) to test exactly what ships.
3. Run `npm run e2e`. Every flow must pass. If one fails, open
   `e2e/results/artifacts/` for the screenshot and the step that failed.

Do not ship while a flow fails, unless the failure is a known bug listed in the PR and accepted.

## Prerequisites

- **Maestro**: `curl -Ls "https://get.maestro.mobile.dev" | bash` (installs to `~/.maestro/bin`).
  If that host is blocked, download `maestro.zip` from
  github.com/mobile-dev-inc/maestro/releases and unzip it into `~/.maestro`.
- **Java 17+**: `run.sh` uses Homebrew's `openjdk@17` when the default `java` is older.
- **The app on a booted simulator**: `npx expo run:ios` once. `npm run e2e` picks the first booted
  simulator; set `E2E_DEVICE=<udid>` to choose one.
- **A signed-in session**: the flows keep the app's data between launches (`clearState: false`).
  Sign in to the demo account by hand once on the simulator. To sign in automatically on a fresh
  simulator instead, copy `e2e/.env.example` to `e2e/.env.local` (gitignored) and set
  `STACKS_E2E_EMAIL` and `STACKS_E2E_PASSWORD`. Never commit them.
- **Metro on another port**: debug builds load JS from `METRO_HOST` (default `localhost:8081`),
  passed as the `RCT_jsLocation` launch argument. Set it in `.env.local` or run
  `METRO_HOST=localhost:8082 npm run e2e`.

## Running

```sh
npm run e2e                                   # all flows, iOS
npm run e2e:android                           # all flows, Android emulator (not yet verified)
e2e/run.sh ios flows/08-search.yaml           # one flow
e2e/run.sh ios flows --include-tags routes    # by tag
```

Results: `e2e/results/report.xml` (JUnit) and `e2e/results/artifacts/` (screenshots, logs).

## Adding a screen

1. Add its route to `flows/13-every-route.yaml`: `openLink: "betterstacks://<route>"` and an
   `assertVisible` on text that only that screen shows. A route with an id: use the demo account's id
   through an env default, or `0` to check the screen's own error state.
2. If people reach it from the UI, add the steps to the flow for that area (or a new
   `NN-name.yaml`, added to `flows/config.yaml`): open it the way a person would, assert what it
   shows, go back.
3. Run that flow, then the whole suite.

How to write steps:

- Find selectors with `maestro hierarchy` while the screen is open. Text and
  `accessibilityLabel` both match; selectors are regular expressions (escape `? ( ) .`).
- Assert visible text, not only "it didn't crash".
- Do not save, heart, edit, delete or send anything. Open, look, dismiss.
- Back: a screen's own `Back` button or `id: BackButton` (native header). Some back buttons
  (collection/[id], quick-notes, quick-note-editor) are icon-only and not exposed to
  accessibility, so Maestro can't find them, not even by a testID. There, use
  `runFlow: _subflows/swipe-back.yaml`.
- Sheets made with `BottomSheet` close by tapping above them (`tapOn: point: "50%,12%"`); the
  full-screen `Close` element is the backdrop.
- After opening a save, `runFlow: _subflows/dismiss-overlays.yaml` clears the App Store rating prompt.
