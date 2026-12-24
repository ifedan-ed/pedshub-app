# PedsHub for iPhone and Android

The PedsHub learner app: a pediatric question bank, study plans, flashcards,
a reading library with articles read aloud, heart and ECG labs, and an AI
tutor. What is saved on the phone can be read offline, and answers given
offline are sent when the connection is back.

- [App Store](https://apps.apple.com/app/id6819116004)
- [Google Play](https://play.google.com/store/apps/details?id=com.pedshub.app)

It is an Expo (SDK 57) and React Native project in TypeScript, for the same
accounts as the website.

## Layout

| | |
|---|---|
| `src/app/` | the screens (Expo Router) |
| `src/components/`, `src/lib/` | what the screens are made of; the API client, saved data and rules |
| `src/shared/` | code the website uses too |
| `modules/` | the app's own native code: the audio player and [selectable text](modules/rich-text/README.md) |
| `tests/` | unit tests |
| `fastlane/` | the store build |
| `../frontend/src/lab/` | the lab drawings and data, shared with the website |

## Running

With Node 22, and Xcode or Android Studio for the native build:

```sh
npm ci
npx expo run:ios        # or: npx expo run:android
```

This builds the app for a simulator or emulator and starts it. Expo Go
cannot run all of it, because of the native modules. After the first build
`npm start` is enough.

The app talks to `https://pedshub.com` (`src/lib/server.ts`), so you need a
PedsHub account to sign in.

## Checking

```sh
npm run typecheck
npm run lint
npm test
```

Some tests compare the app with the website's code, which is not in this
copy, and fail here: `parity`, `listen-parity`, `widgets-registry`,
`widgets-euler-method` and `widgets-exponential-decay`. The scripts `e2e`,
`update:safe` and `api:pull` do not work here either.

## Store builds

GitHub Actions makes them with fastlane, started by hand: see the
[main README](../README.md#store-builds).
