# PedsHub phone app

The source of the PedsHub app for iPhone and Android: a pediatric question
bank with flashcards, a reading library and study plans, built with Expo and
React Native.

The app is in `mobile/`. A few modules under `frontend/src/lab/` (the heart
and lab drawings) are shared with the PedsHub website and read from there.

## Running

```sh
cd mobile
npm ci
npx expo run:ios        # or: npx expo run:android
```

[mobile/README.md](mobile/README.md) says more: the layout, the server the
app talks to, and the checks that work in this copy.

## Store builds

The workflow "Phone apps" (`.github/workflows/phone-apps.yml`) builds the
app for iPhone, Android or both, signs it with the store keys kept in the
repository's secrets and uploads it to TestFlight or a Google Play track. It
runs only when started by hand. The steps are in `mobile/fastlane/Fastfile`.
Each uploaded build is recorded as a release of this repository.

This repository is a copy made from the app's own repository, where it is
developed. Changes are not taken here. To report a problem with the
app, open an issue here.
