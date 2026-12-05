# PedsHub for iPhone and Android

The PedsHub learner app, built with Expo (SDK 57) and Expo Router, on the
same API as the web app (`/api/v1`), so sessions, scores, cards and reading
carry over both ways.

It follows the phone's light or dark setting, and changes with it while open:
the light look is the website's default theme, the dark one the same slate
and blue at night (`src/lib/theme.ts`, one palette per scheme with the same
keys). The setting is `userInterfaceStyle: "automatic"` in `app.json`, so
it reaches phones with the next native build, not over the air.

- **Home**: search (opens the search screen), continue a session, quick starts, cards due, progress (percentages only).
- **Study**: quick picks (new, missed, saved, practice exam), the session builder
  (questions, topics, how many, learning or exam), and your sessions.
- **Session player**: learning mode shows right or wrong and the explanation after
  each answer (or "Show answer"); exam mode has the clock, a question map and
  hand in. Each answer is saved as it's given; where you are is saved as you go
  (600 ms after each change, and every 15 s while an exam clock runs). After
  90 seconds without a touch or a scroll an exam asks whether you're still
  there and stops the clock, as the website does. **When an exam's clock runs
  out, the app hands the block in by itself** if it is online (retrying after
  5 s, then longer, up to a minute); the website instead shows Time's Up and
  hands in when you press Close. **Offline at time-up**, the app says so,
  keeps the answers and queues the hand-in in the outbox after them; it goes
  as soon as the connection is back, whether the session is still open or
  not (`e2e/app/exam-offline-hand-in.spec.js`).
- **Results**: the score, then every question with your answer and why.
- **Cards**: the website's Decks page. Today across your decks (with done today,
  leeches and the exam date), Before the exam, and your decks as a tree of main
  decks and sub-decks. A deck's sheet studies it or every card in it, rates it,
  sets its preset and whether it is in Today, opens its statistics, custom study
  and cards, resets your progress in it, or takes it off your list (both undoable).
  Statistics, Custom study, Your cards and Study settings are screens of their own.
- **Labs**: the library's first folder, as on the website. Labs → Cardiology
  opens the cardiology lab, with the website's sections and addresses:
  - Hearts (`/lab/cardiology?heart=<name>`): the circulation explorer. Pick a
    heart, switch arrows, saturations, pressures and names, tap a chamber,
    vessel or feature for what the data says about it (the rest fades), step
    through its stages, open its operations, models and article.
  - Operations (`/lab/cardiology/operations`, `…/operations/<id>?step=<n>`,
    `…/paths/<id>?stage=<n>&heart=<name>`): the stage paths and every
    operation step by step, with what each step is about, the numbers that
    changed, saturations before and after, and a static figure where the heart
    drawer cannot draw the step.
  - Models (`/lab/cardiology/models`, `…/models/<id>?heart=<name>`): a slider
    model over a heart, with its presets, actions, results, the mixing curve
    with its target band, the model's own words when out of range, and its
    equations and sources in a closed block.
  - Cases (`/lab/cardiology/cases`, `…/cases/<id>?step=<n>`): the bedside
    cases, marked as answered; a step's picture is unnamed until its questions
    are answered.
  - ECG (`/lab/ecg/<section>/<entry>/<ecg>`): normal by age, lesions, rhythms
    and practice with calipers (tap two points; drag a handle). The 12-lead
    page scrolls sideways in its own box.

  The drawers, the logic and the data are the website's own files
  (`../frontend/src/lab`, the `@lab/…` imports), bundled through
  `metro.config.js`, so a heart or an ECG is the same in the article, on the
  website and here; the screens (`src/app/(app)/lab`) and their pieces
  (`src/components/lab`, `src/lib/lab`) only draw and hold choices. Each part
  of the data is read only when a lab screen first needs it. Drawings follow
  the phone's colour scheme, as Dr Ike's figures and the rest of the app do. The list of labs is the
  website's `frontend/src/lab/labs.js`. JavaScript only: it reaches installed
  builds over the air (react-native-svg has been in every build; sliders and
  calipers use React Native's own touch handling).
- **Library**: every article, filtered as you type; the reader with Summary / Long /
  Clinical versions and cross-references that open in the app (in the summary at the
  top too; in list rows a summary shows only the linked words). Opened from a search
  (here or under More), the words searched for are marked as on the website (every
  word of three letters or more, up to six) and the reader opens at the first of
  them — in another version when the usual one has none. Only article results carry
  the words; a picture result opens its article unmarked. An article's text is drawn
  again only when it changes, so an open article no longer flashes. (Both are in the
  code since 2026-10-08 and reach phones with the next over-the-air update; see
  [docs/limits.md](../docs/limits.md#changed-or-removed-on-2026-10-08).)
  A video clip in an article is a still box in the clip's own shape (16:9 only
  when the server sent no size), which opens the figure viewer; the app has no
  player yet. The viewer's box is that shape too, wherever the clip was opened
  from (an article, a collection), before the viewer's own lookup has answered.
  (In the code since 2026-10-10; it was 16:9 for every clip until the next
  over-the-air update.)
- **Listen** (in an article; needs the app's next native build, see below):
  the version on screen read aloud from the section being read, with the
  website's player, wording and yellow read-along. A bar docked at the foot
  (play or pause, the section and where it is, ±10 s, close) opens in place
  into the whole player (the section's seek bar, previous and next section,
  speeds 0.75× to 2×, mute); on an iPad or any window 640 pt or wider it is
  one wide bar, its speed one chip that opens the six. The sentence being read is lit, the word more strongly when
  the clip has its own timings, a picture, widget or table row outlined, and
  kept in sight; scrolling away shows **Back to reading**; a tap on a sentence
  or a table cell reads from there. It plays on with the screen locked or
  another app in front, and answers the lock screen, Control Center, the
  media notification, headphones and the car: on iPhone the lock screen and
  Control Center skip ±10 s and headphones change section; on Android the
  notification has both. After the end, Play starts again from the top. Leaving the
  article, switching version or signing out stops it; another screen opened
  over the article pauses it. The article's introduction is now drawn under
  its summary as on the website (it is read with it). Clips are downloaded to
  the cache (200 MB, deleted at sign-out). Every timer:
  [docs/limits.md](../docs/limits.md#app-listen); the design:
  [docs/internals/app-listen.md](../docs/internals/app-listen.md).
- **AI Mode**: ask Dr Ike. Each source an answer cites is a numbered mark in
  the text: a tap opens the article at its section, or for a PubMed paper
  shows the passage used and a link to PubMed. An answer appears as it is
  written, a word at a time at a steady pace and already formatted (tables a
  row at a time, bold and links once complete, never a raw asterisk or
  pipe); new paragraphs and rows fade in, except under Reduce Motion. The
  chats are in a drawer from the left, as in the Tools app: Search chats,
  Pinned, then Today, Yesterday, Previous 3, 7 and 30 days and months, and
  your account at the bottom. A long press on a chat (or ⋯ on the open one)
  renames, pins or deletes it.
- **Selecting and copying** (needs the app's next native build, see below):
  the words of an article and its summary, a question's stem, the reasons
  under its options, its explanation and key points, an AI answer and the
  question asked, a lab case's stem and reasoning, and a PubMed passage are
  selectable with the phone's own long press, handles and menu (Copy, Look
  Up, Translate, Share), a paragraph at a time. Pictures, figures, widgets
  and tables are as before; labels, buttons and list rows are not
  selectable, nor a flashcard's face (it is tapped to turn and swiped to
  rate). A long explanation or AI answer (280 characters or more) has a
  quiet Copy icon for all its words: no pictures or Markdown marks, a
  table's rows as lines, an answer's citations as [n] with its sources
  listed under it. VoiceOver and TalkBack find and open the links inside a
  selectable paragraph (cross-references, an answer's citations) as the
  phone's own links.
- **More**: search (articles, flashcards, pictures), where you're signed in, sign out.

## Staying up to date, and working offline

- **The screen refreshes itself**: every 60 seconds while the app is in front,
  when it comes back to the front, when the connection returns, and after
  changes waiting on the phone have been sent (they are always sent first, so
  what comes back already includes them). Work done on the website shows up
  here within a minute.
- **Two things are left alone by that refresh**: a session being sat or a deck
  being studied (`meta.sitting`: reloading one mid-way started it again), and
  an article already on screen (`meta.reading`: its text doesn't change under
  the reader, and each refresh fetched the whole article again). An article is
  read afresh the next time it is opened, and one that failed to load is still
  retried by the refresh. (The article exception is in the code since
  2026-10-08 and reaches phones with the next over-the-air update; until then
  an open article is fetched again every minute.)
- **What the server last said is kept on the phone for a week**, so the app
  opens on what it showed last and works without a connection
  (`src/lib/cachePersister.ts`, `src/lib/cacheShelf.ts`). Each screen's data
  is its own file in the phone's cache folder, encrypted (AES-256-GCM, the
  key in the Keychain or Keystore like the sign-in tokens), written only
  when it changed. Up to 8 million characters in all, the oldest dropped
  first; one item over 1.5 million is not kept. Signing out deletes the
  files and the key.
- **Starting**: the splash stays until the first screen can be drawn with
  what the phone has (the sign-in read and the saved data restored, at most
  2.5 s for the data), then goes on that screen's first frame, so there is
  never a blank or white frame in between. Nothing waits for the network:
  the sign-in form shows at once (with the sign-in options the server last
  gave, kept on the phone), a screen with nothing saved yet shows grey placeholders
  (`src/components/Skeleton.tsx`) until the server answers, or "You're
  offline" when there is no connection (never an untrue "nothing here"),
  and an update
  sent over the air is downloaded behind the screen and used from the next
  start.
- **Start-up walk** (`.maestro/start`, `.eas/workflows/start.yml` and
  `start-rerun.yml`): the first start after installing, a signed-in cold
  start and an offline cold start, filmed on an Android emulator and an
  iPhone simulator in light and dark mode, and on Android on a slow
  network; `scripts/start-frames.py` times each film.
- **Changes made offline wait on the phone** (answers, card ratings, saves,
  "read" marks, where you are in a session) and are sent in order when the
  connection is back: retried after 2 s, then longer, up to a minute. The
  queue waits on no answer, 401, 408, 429 or a server error; any other
  refusal ends that change, and **the bar at the top says what was not saved
  and why** until it is tapped away. **Signing out sends what it can first**;
  if anything still can't go (offline, server trouble) the app says how much
  and asks before deleting it, because it belongs to the person leaving. A
  sign-out forced by an ended sign-in cannot send it: the sign-in screen
  says how many changes were not saved.
- **The sign-in token** is refreshed alongside a request in its last hour; a
  failed refresh is tried once more after 3 s, and only a 400 or 401 from the
  server signs you out. A dropped connection never does.
- **Pictures** that fail are asked for again after 1 s and 3 s, then show Try
  again.

Every timer and limit, the app's and the server's, is in
[docs/limits.md](../docs/limits.md#app-iphone-and-android).

## Daily practice reminder

One notification a day, "Your daily practice is ready", "10 questions and 4
cards due", at the person's usual practice time (the average start of their
sessions over the last week, on this phone's clock; 19:00 with none),
pedshub-go docs/daily-practice.md. No settings: the server picks the time,
and the phone's own notification setting is the only switch.

- Asked once, right after the person's first finished practice session on
  this phone (a study session's last answer, or an exam handed in), as the
  website asks inside its Finish click: the system's own prompt, nothing of
  the app's. Never at start, never again after an answer (allowed or
  refused), and never in the way of the finish (`askOnceAfterFinish`,
  `src/lib/push.ts`, started by the session screen and not waited for).
  That it was asked is kept on the phone (AsyncStorage `push-asked`: it
  stays through signing out, and goes with a reinstall, as iOS's
  permission does).
- Allowed: this phone's native token is registered with the account
  (`POST /me/push-devices`, `kind` `apns` on iOS, `fcm` on Android, with the
  phone's time zone and native version). The system gets 15 s to hand the
  token over (`TOKEN_WAIT_MS`): a phone without push services logs a line
  and registers nothing, with no hang.
- After that: registered again on each start signed in (a new zone, a new
  version, another account), and whenever the system hands the phone a new
  token (the old one is taken off, `DELETE /me/push-devices/{kind}/{token}`).
  Refused, or taken away later in the phone's Settings: nothing more is
  asked or said; a token registered before is taken off at the next start.
  Allowed later in Settings: registered at the next start. Signing out names
  the phone so the server removes it.
- Native tokens only (`getDevicePushTokenAsync`): the server sends straight
  to Apple (APNs) and Google (FCM v1). No Expo push token, no Expo push
  service, no FCM key on EAS.
- A tap opens today's session (`/daily-practice`, which asks the server for
  it and opens the player; the same session on a second tap), or the cards.
- Android: the channel "Daily practice" (made before permission is asked, as
  Android 13 needs), so it can be muted alone; the small icon is
  `assets/notification-icon.png` (the logo as a white silhouette, 96 px).

**Builds.** expo-notifications is native: it came with the 1.3.0 build. The
JavaScript also runs on 1.2.0 without it, so nothing imports
expo-notifications at the top: `notifications()` in `src/lib/push.ts` first
asks `requireOptionalNativeModule("ExpoPushTokenManager")` (null, not a
throw, when the build lacks it) and only then requires the package. There
nothing is asked and nothing happens; `tests/push.test.cjs` holds
that the package is never loaded there and that no other file imports it.

What the native build has:

- iOS: the push entitlement (`aps-environment`, added by the
  `expo-notifications` config plugin in app.json). The APNs key is the
  server's own (`APNS_KEY` in pedshub-go's go.env), not Expo's.
- Android: `google-services.json` of the Firebase project `danitex-apps`
  (which has `com.pedshub.app`), from the EAS file variable
  `GOOGLE_SERVICES_JSON` (environments production, preview, development;
  the same file is `the build server's copy of google-services.json` here).
  `app.config.js` sets `android.googleServicesFile` from it and stops an
  Android EAS build without it. The fingerprint counts the file's contents,
  so `npm run update:safe` needs
  `GOOGLE_SERVICES_JSON=the build server's copy of google-services.json` for
  Android. The server sends to Android once `FCM_SERVICE_ACCOUNT` is set.

## Update notification

When a new PedsHub is on the App Store, an iPhone still on an older one gets
one notification, "PedsHub 1.2.0 is available", "Update for the latest
improvements.", in its daytime (10:00 to 20:00 on its clock), once per
version; tapping it opens the App Store page (pedshub-go
docs/update-notify.md). It replaced the update banner on Home (the owner,
2026-11-13: notifications only). No settings: the phone's own notification
switch is the off switch. It reaches only phones that allowed the daily
practice reminder (the only registered ones).

- Every registration (`POST /me/push-devices`, after the first finish and
  on each start signed in once allowed) carries `app_version`, this build's native
  version from expo-application's `nativeApplicationVersion`
  (`nativeVersion`, `src/lib/push.ts`). The server keeps it, so a phone that
  updated from the store is not told again. expo-application is native
  code, asked for the same way as expo-notifications
  (`requireOptionalNativeModule("ExpoApplication")`): a build without it
  registers nothing rather than sending a made-up version.
- A tap: `open` `app-store` opens its `url` (Apple's store page) with
  `Linking.openURL`, through the reminder's own tap handling (`followTaps`);
  only an `https://apps.apple.com/` or `itms-apps://` address is opened.
- Android: nothing. The server skips Android phones (Google Play's internal
  track only, no public store page to open).

## Studying cards

The study screen works the way the website's does (FlashcardStudyPage), with the
same requests:

- Tap the card for the answer, then Again, Hard, Good or Easy; each button shows
  when the card comes back. Swipe left for Again and right for Good once the
  answer is up.
- A press moves on at once and is saved behind, kept on the phone until the
  server has it. A card whose button said less than half a day comes back in the
  same sitting, and the server's answer then corrects where it went.
- Undo takes back the last press: one not yet sent is simply dropped, one on its
  way is undone on the server. The ⋯ menu buries a card until tomorrow or
  suspends it, for you only.
- A card that lapses eight times is suspended as a leech.
- Custom study goes through what a search finds and records nothing: Again puts
  the card at the end of the run, Got it is done with it.
- Before the exam takes the cards you have met, weakest first, from the decks
  ticked; the presses schedule as usual.
- Ordering, matching and list cards are checked on the phone and the result is
  shown; the rating is always yours. Cloze, table cloze, image occlusion and
  diagram cards are drawn as on the website, and the five coloured highlights
  (red flag, first-line, avoid, key number, mechanism) show with a colour key.

## Tests

```bash
npm test             # in Node, no build: parity, study logic and the API contract
npm run e2e          # the native app on an Android emulator in EAS, against the real API
```

- **Parity** (`tests/parity.test.cjs`): the app's own copies of website logic (the
  deck tree, highlights and cross-references, card grading, exam dates, presets,
  steps, due wording) run beside the website's code in `../frontend/src` on the
  same inputs and must give the same answers.
- **Reading** (`tests/reading.test.cjs`, `tests/reading-render.test.cjs`):
  where a selectable paragraph is the native text view and where React
  Native's Text, the words Copy takes, when Copy is offered, and that every
  run inside a selectable paragraph is drawn as one. The second draws
  articles and AI answers under Node (`tests/rn-render.cjs`: the real
  Markdown, ReadingText and rich text module code, React Native and the
  native view stood in for) and checks what reaches the text view on both
  phones: every run with a font size and colour, a box in a block refused,
  a link opened through it, and a citation tappable across its chip. On the
  phones, `.maestro/rich-text.yaml` selects, copies and pastes back an AI
  answer and a lesson-style article and taps a link (EAS walkthrough,
  `.eas/workflows/rich-text-walk.yml`). In the web build,
  `../e2e/app/text-selection.spec.js` drags a selection in an article, an
  explanation and an AI answer, opens a cross-reference from a selectable
  paragraph and checks what Copy copied.
- **Widgets** (`tests/widgets-*.test.cjs`): each article widget's maths and data
  (`src/components/widgets/*Math.ts`, and `src/shared/widgets`, the one copy the
  website runs too), held to what the website's own widgets computed before they
  were deleted (recorded in `tests/site-widgets/`, see `tests/liftSource.cjs`);
  the slider's keys and geometry; and the website placing exactly the app's
  widget names (`tests/widgets-registry.test.cjs`).
- **Lab** (`tests/lab.test.cjs`, `tests/lab-parts.test.cjs`): every heart the
  explorer lists, every operation step and stage, every model at its start on
  every heart it drives, every ECG (with the practice marks and calipers) and
  every case step, drawn through the app's own mappings (an element or
  attribute the app does not draw is a failure, not a blank; static figures go
  through react-native-svg's own parser); the switches and the fading as on the
  website; on every case's first step, nothing names the picture until it is
  answered; each address has its screen. In the web build,
  `../e2e/app/lab.spec.js` and `../e2e/app/lab-parts.spec.js`.
- **Saved cache** (`tests/cache-persister.test.cjs`): one entry per query,
  written only when it changed, the index after its entries, the size
  limits, damaged entries dropped alone, the old one-value cache read once,
  sign-out never overtaken by a write. In the web build,
  `../e2e/app/start-offline.spec.js`: Home opens on what was saved with the
  server unreachable, and an offline list with nothing saved says so.
- **Study logic** (`tests/sitting.test.cjs`): the sitting through the scenarios
  the website's own study page is tested on.
- **API contract** (`tests/api-contract.test.cjs`): every request the app's
  request functions build, and every API call written in `src`, is checked against
  `openapi.json`: the route and method exist, query
  parameters are ones the server reads with values it accepts, and bodies
  validate and carry no field the server would ignore. `openapi.json` is a
  snapshot of the retired Python backend's schema: the Go API serves none, so
  it is not refreshed (`npm run api:pull` gets a 404).
- **Listen** (`tests/listen-*.test.cjs`): the website's own listen code
  (`frontend/src/components/listen`) beside the app's ports on the same
  inputs (`listen-parity`); the read-along's text against the website's page
  cases and the server's figure addresses (`listen-page-text`); what is lit
  (`listen-paint`); the player's engine with a fake native module through
  every case of the website's ListenPlayer.test.jsx and the app's own
  (`listen-engine`, with the documented timer values pinned); following
  (`listen-follow`, `listen-while-active`); the clip cache (`listen-clips`).
  In the web build, `../e2e/app/article-listen.spec.js`. On EAS,
  `.maestro/listen.yaml`, which first checks the article's audio is all
  made, so a run never pays for any (RELEASING.md).
- **Web build** (`../e2e/app`; `npm run test:app` in `../e2e`): the app's web export
  in Chrome (Pixel 7) and WebKit (iPhone 13) against a stubbed API, for what a screen
  does over time — the one-minute refresh, coming back to the front, an open article
  left alone, the searched words marked in an article — and for journeys from one
  screen to the next. It builds `dist/` itself. No stack and no build credit.
- **Integrated** (`.maestro`, `.eas/workflows/e2e-android.yml`, `scripts/e2e.sh`):
  an e2e build of the app (eas.json `e2e`) on an EAS Android emulator (Pixel 7),
  signed in as the test account (user 27, screenshots@pedshub.test) and talking
  to pedshub.com. The script mints a two-hour session with pedshub-go's
  `test-session` command in the API container (`docker exec quiz-go-api-1
  test-session mint`; only accounts in the API's `TEST_SESSION_ACCOUNTS` can
  have one), stores it as the EAS secret `MAESTRO_E2E_ACCESS` (masked in the
  run's logs), waits for the run, then revokes that session. Other sessions of
  the test account keep working. Each flow puts back what it
  changes (an undone rating, a removal undone, a cancelled reset); custom study
  records nothing. `scripts/e2e.sh --build <id>` runs the flows again on an
  earlier e2e build. Only the e2e build can be signed in this way
  (`EXPO_PUBLIC_E2E=1`, `src/app/e2e-signin.tsx`).

## Signing in

The app signs in with PedsHub's own sign-in on its own screens
(`src/app/signin.tsx`, `src/lib/signin.ts`): the email, then a password or
an emailed code, a passkey, and a second step when the server asks for one.
The server is pedshub-go on Zitadel (its `docs/signin.md`). The answer is an
access token and a refresh token, kept in the Keychain or Keystore. No
browser sheet is used, so nothing is shared with the phone's browser.
A sign-in lasts until the person signs out, and ends after 180 days without
opening the app. The phone can also sign a computer in by scanning the QR
code the website shows. Sign-ins are listed under More → Sign-in &
security.

The phone keeps the known-device token each sign-in returns
(`src/lib/knownDevice.ts`) and sends it with the next one, so wrong
passwords tried on other devices never lock the owner out of this phone.
It stays through sign-out.

## Crash reports

The app sends its crashes to GlitchTip, project pedshub-app, through
PedsHub's server, and holds no key of the collector. JavaScript errors go by
the SDK's tunnel to `https://pedshub.com/api/v1/errors/app` with the header
`X-PedsHub-App: 1` (the fetch transport, as the default native one ignores
the tunnel). Native crashes are sent by the native SDKs themselves to the
placeholder DSN's address, `https://pedshub.com/api/v1/errors/app/api/0/envelope/`,
marked by its key `pedshub_app`. The server (pedshub-go
`docs/crash-reports.md`) counts each report (20 per address per 10 minutes,
300 an hour in all), builds it again from the same allow-list and forwards
it with the real DSN. A report carries the app's version and build, the update
channel (its environment: production on the App Store build, preview on the
APK), the phone's model and system version, and the error's stack. Nothing
about the person: no name, email, user id, IP address, sign-in token,
request, answer or device name, and no breadcrumbs, screenshots, view trees,
sessions or performance traces. `src/lib/crashOptions.ts` sets the SDK so;
JavaScript errors then pass through `scrubEvent`
(`src/shared/crash/scrub.ts`, shared with the website), which builds each
report from an allow-list and blanks emails, phone numbers, tokens and URL
queries in an error's text. Native crashes are written by the native SDKs
and are kept as bare by the same options. GlitchTip scrubs again at ingest
and keeps reports 90 days. Off in development. Tests: `tests/crash.test.cjs`.

The SDK is native (`@sentry/react-native` and its config plugin in
`app.json`), so it reaches phones with the next store build only; an
over-the-air update cannot add it.

Source maps, so a report's stack reads as source:

- Store builds upload them (and the iPhone build's debug symbols) by
  themselves, with `SENTRY_AUTH_TOKEN` set: on GitHub, a secret of the
  public copy's `release` environment; on EAS, an environment variable of
  the project in every environment that builds (production, preview).
  Without it the build's upload step fails the build; set
  `SENTRY_DISABLE_AUTO_UPLOAD=true` instead to build without maps. The e2e
  profile (test builds in the development environment, never installed by
  anyone) does exactly that in eas.json.
  `metro.config.js` (`getSentryExpoConfig`) writes a debug id into each
  bundle and its map, by which GlitchTip matches them.
- Over-the-air updates: `npm run update:safe` sends each published update's
  maps (`sentry-expo-upload-sourcemaps dist`) when `SENTRY_AUTH_TOKEN` is set
  in its environment, and says so in its table when it is not.

The token is GlitchTip's "source-map uploads" token.

## Developing

```bash
npm install
npx expo start
npx tsc --noEmit && npx expo lint
npm test             # unit, parity and API-contract tests (node --test tests/*.test.cjs)
npm run types        # regenerate src/lib/openapi.d.ts from ./openapi.json
```

## Building

Builds never run on the server. Store builds are made with fastlane on
GitHub's runners from a public copy of the app's code alone
(github.com/ifedan-ed/pedshub-app, made by
`tools/public-app-mirror/public-mirror.sh --push`; [RELEASING.md](RELEASING.md),
"Store builds on GitHub"), each recorded there so updates target it like
an EAS build. Store builds and over-the-air
updates are started from ops-ansible's `apps.yml`
(`-e apps=pedshub -e kind=check|update|store`); an update runs
`scripts/safe-update.mjs` in each build line's checkout, which publishes
only to the installed builds whose fingerprint that checkout matches
([RELEASING.md](RELEASING.md)). Never a bare `eas update`. Bundle ID and
package `com.pedshub.app`, scheme `pedshub://`.

`modules/listen-audio` is native code of the app's own (Listen's player: Swift
on iPhone, Kotlin with Media3 on Android, autolinked from `modules/`), with
`ios.infoPlist.UIBackgroundModes: ["audio"]` in `app.json`. A change to either
needs a new build; Expo Go does not have the module, so working on Listen
needs a development build (`npx expo run:ios|android` or
`eas build --profile development`).

Selecting text uses native code of the app's own, `modules/rich-text` (the
same module as danitex's apps; Swift and Kotlin, autolinked from
`modules/`): a selectable paragraph is the phone's own text view (a
UITextView on the iPhone, a TextView on Android) given the paragraph's runs
(`src/components/ReadingText.tsx`), and `expo-clipboard` (the Copy icon,
`src/components/CopyText.tsx`). It replaced Bluesky's text view library
(`@bsky.app/react-native-uitextview`, removed), which had no accessibility
of its own. A change to the module needs a new build; builds without it have
a different fingerprint, so no update with it reaches those builds. The
module's Jest tests (`modules/rich-text/src/__tests__`) run in danitex's
app, which has Jest; here `tests/reading-render.test.cjs` draws through it.
The module folder is kept identical in every app that has it: a fix goes
into all the copies together, and `tests/rich-text-checksum.test.cjs`
fails when this copy no longer matches the hash in
`modules/rich-text/CHECKSUM` (the module's README says how to record a new
one). A heading in an article or answer is a heading to VoiceOver and
TalkBack: its paragraph's text view carries the heading trait itself.

## Releasing

Builds, over-the-air updates, TestFlight and App Store: **read [RELEASING.md](RELEASING.md) first.** It has the IDs, the exact commands and the known hiccups.
