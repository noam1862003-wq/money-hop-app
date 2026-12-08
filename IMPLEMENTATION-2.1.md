# Money Hop 2.1.0 — implementation notes

Version: `2.1.0`, Android `versionCode 7` (app.json, package.json, android/app/build.gradle).
`applicationId` unchanged (`com.noam.moneyhop`). WorkManager / `WorkDatabase_Impl` and worklets keep
rules in `android/app/proguard-rules.pro` are untouched. New Architecture / Hermes unchanged.

## (a) Why 2.0.2 stuttered (diagnosis)

1. **Mascot = ~13 concurrent `Animated.loop`s + layered PNGs** (538×900 body, ears, mouth, paw, goggles…),
   with a random-timer jitter loop in Obsession mode and `setTimeout` chains in Intro. Many layers composited
   every frame, plus JS-scheduled restarts.
2. **Every `<Txt>` called `useApp()`.** Any context change (rates, `refreshing`, `status`, `targets`) re-rendered
   every text node on every mounted screen.
3. **Context value churn:** `t = makeT(lang)` was rebuilt on every value change (breaking downstream
   `useMemo`s); `refreshing` toggled twice per refresh; `targets` got a new array identity after every
   refresh even when nothing changed (plus a disk write).
4. **Network work during first paint:** the refresh started immediately at boot — a ~370-day history JSON parse
   + `JSON.stringify` cache write on the JS thread while the intro animation ran.
5. **Full-year re-download every refresh** (and every background wake-up) instead of an incremental top-up.
6. **Background task did network work even with no targets**, and re-downloaded full history every ~15 min wake-up.
   (It is only invoked by WorkManager — there is no foreground loop calling it; verified by grep.)
7. **Home screen rendered ~35 currency rows inline in a ScrollView**; each row subscribed to context; Settings
   rendered 14 + 14 language rows; Obsession cards ran per-card `Animated` push values + regression math.
8. **Oversized bitmaps:** Settings showed a 538×900 PNG at 66×110; mascot art was 5.8 MB of full-size PNG layers.
9. **Per-component listeners:** each Mascot/Skeleton registered its own `AccessibilityInfo` listener; tab buttons
   were re-created every TabBar render; chart scrubbing fired one haptic per data point.
10. Logging: app code contains no `console.*`; release bundles now strip it anyway (below).

## (b) Concrete fixes

| Area | Change |
| --- | --- |
| Context | `useIsRTL()` (direction-only context) used by `Txt`/`SpeechBubble`; `useAppStatus()` for `status/offline/refreshing`; `t` memoised on language; `persistTargets` skips state+disk write when unchanged. |
| First paint | Cached rates render immediately; with a cache the network refresh is deferred ~2.5 s (intro done); with no cache it starts at once but never blocks the skeleton. |
| Rates | `fetchRates(cached)` tops up only the days since the last cached date (falls back to full year if cache is thin/old); history trimmed to ~380 days. |
| Background task | Returns before any network call when there are no targets; reuses cached history (incremental). Not run in the foreground. |
| Lists | Home and Obsession are virtualised `FlatList`s; rows/cards are `React.memo` with plain props and stable callbacks. |
| Tabs | `App.tsx`: lazy-mount then keep mounted (`display:none`); every screen gets `active`; `TabBar` memoised. State (chat, converter, chart pair) survives tab switches. |
| Animation | Mascot is UI-thread driven (see c). Intro no longer slides a cut-out. Shared single subscriptions for reduce-motion and app-foreground (`useSyncExternalStore`). Skeletons are static under reduce-motion. Chart haptics throttled (`tapThrottled`). |
| Bitmaps | Settings hat → 160×268 asset (`assets/hoppy-hat.png`, 56 KB) with `resizeMethod="resize"`; old layered mascot art is no longer referenced (not bundled). Frame Images use `resizeMethod="resize"`, `fadeDuration={0}`. |
| Logging | `metro.config.js` drops `console.*` in production minification (loads OK; not exercised in a release build here). |
| TTS | `speech.ts` is an inert stub (`SPEECH_ENABLED=false`); `expo-speech` is no longer imported; `TtsHelpModal`, voice toggle, voice-language and spoken-language settings removed. |

Files with a perf comment at the top: `AppContext.tsx`, `Mascot.tsx`, `HoppyAdvisor.tsx`, `Intro.tsx`, `TabBar.tsx`,
`Txt.tsx`, `HomeScreen.tsx`, `ObsessionScreen.tsx`, `SettingsScreen.tsx`, `App.tsx`, `ratesTask.ts`, `anim.ts`, `appActive.ts`.

## (c) Flipbook state machine

* `src/hoppy/machine.ts` — pure TS, frame-count driven, unit tested (`npm run test:logic`).
  * Base modes: **idle** (ping-pong over 7 frames + random 2–5 s **blink** overlay), **talk** (53-frame loop),
    **crazy** (73 frames: goggles-on intro once, then loops frames 21→72 — the lowest-seam loop point measured),
    **walk-in** (108 frames once, then settles into idle frame 4 — walk frame 107 is pixel-identical to it).
  * Overlay: **tap** (18 frames, one-shot, then the frozen base resumes). Tap during walk-in skips to idle then reacts;
    tap is ignored in crazy so the loop never breaks.
  * Re-requesting the current mode is a no-op, so parent re-renders never restart a clip.
* `src/hoppy/ring.ts` — 4-slot image ring: current frame + next two pre-mounted (hidden) so decoding happens before
  display; the visible layer is never re-sourced; the previous layer stays for a ~100 ms cross-fade on clip changes
  (not for walk→idle).
* `src/components/Mascot.tsx` — `React.memo`. A Reanimated `useFrameCallback` (UI thread) accumulates time and posts
  one `scheduleOnRN` per 1/12 s step (late JS skips frames, never queues). Only this leaf re-renders. The clock stops when
  `active=false`, the app is backgrounded, or reduce-motion is on (static pose).
* API: `<Mascot size mode|clip active tapTick autoWalkIn onPress onSettled />`, modes `idle | talk | tap | crazy | walk-in`.
  `HoppyAdvisor` wraps it with a text speech bubble (tips; tap → tap clip then talk clip for roughly the reading time).
  Home uses `autoWalkIn` once per launch (after the intro); Obsession uses `crazy`; Intro uses idle + tap wave.

## (d) Nabi: demo vs proxy

* Screen `NabiScreen` (tab "Nabi"/«נבי», title «ייעוץ עם נבי»): chat thread, suggestion chips, pinned disclaimer banner,
  a disclaimer card at the start of the thread, an "opinion only" footer on every Nabi message, and
  «זה לא ייעוץ השקעות או המלצה מורשית לקנייה ומכירה» (translated in the other 13 locales).
* **Demo (default):** `src/nabi/engine.ts` answers from the app's cached/live history via `utils/rateStats.ts`: current rate,
  vs 1w / 1m / 1y, 1-year low/high with dates, position in the range, and an opinion on *relative* strength. Multilingual
  currency/intent matching (USD, EUR, GBP, JPY, CHF, ILS and more), follow-ups remember the last pair, and
  "should I buy/sell?" gets a no-advice framing before the numbers. Nothing leaves the device.
* **Proxy:** `src/nabi/remote.ts` posts to `EXPO_PUBLIC_NABI_ENDPOINT` or `app.json → extra.nabiEndpoint` (https only in
  release; empty = demo). On any failure it falls back to demo and says so. `backend/` holds the Vercel function with
  `getRates`, `getHistoryStats` (real, keyless) and `searchNews` (stub) tool calling. **Not deployed; no keys.**
* Obsession cards use the same `rateSnapshot`, so the two screens always agree. "Currency exchange near me" button
  (Home + Obsession, `utils/maps.ts`) opens `https://www.google.com/maps/search/?api=1&query=צ'יינג' near me`
  via `Linking` (Android Maps app / web tab; `geo:` fallback).

## (e) LLM + news cost recommendations (details in `backend/README.md`)

Figures re-checked on **26 Nov 2026** from official pricing pages (not from memory). Recheck before paying.

* **Recommended LLM:** Anthropic Claude API, **Haiku 5.5** (`claude-haiku-5-5`), pay-as-you-go (no monthly plan).
  Official price for prompts ≤100K tokens: **$0.10 / 1M input, $0.50 / 1M output**
  (https://platform.claude.com/docs/en/about-claude/pricing). Nabi turns are well under 100K.
  Estimate: ≈ **$0.00025 per answer**, ≈ **$2.50 per 10,000 answers/month** (about **$5 / 10k** if every turn does a tool round-trip).
  Haiku 4.5 remains $1 / $5 per 1M (much more expensive). Gemini Flash-Lite paid tiers are also more expensive than Haiku 5.5 for this workload; Gemini's free tier is not for production.
* **Recommended news (optional):** **GNews Essential, €49.99/month** (or €479.99/year), 1,000 requests/day, commercial, Hebrew supported
  (https://gnews.io/pricing). Free GNews is non-commercial (100 req/day, 12-hour delay). GNews Business is **€99.99/mo** (5,000/day).
  NewsAPI.org Developer is $0 but **dev-only**; NewsAPI.org Business is **$449/mo** (250,000 requests) — overkill.
  NewsData.io Free is $0 / 200 credits/day with a 12-hour delay (confirm commercial terms); Basic is $199.99/mo.
  Cache news server-side. You can skip news entirely at first ($0).
* **Hosting:** Cloudflare Workers Free or ~$5/mo (commercial use allowed) is the cheapest realistic host; Vercel Pro is ~$20/user/month; Vercel Hobby is non-commercial only.
* Add rate limiting + a provider spend cap before launch; the endpoint is public.

## Verification status and caveats

* `npx tsc --noEmit`: clean. `npx expo lint`: 7 errors, all pre-existing in `LineChart.tsx` (React-compiler ref rules, untouched
  logic); no new warnings. `npm run test:logic` passes (machine, ring, stats, Nabi engine EN/HE).
* **Not run on a device/emulator**, no Gradle builds. Smoothness on a mid-range Galaxy is by design (UI-thread clock, preloaded
  ring, no whole-tree re-renders) but should be confirmed with a dev build; the cross-fade/ring timing in particular.
* The walk clip is 9 s (108 frames @ 12 fps) — tap skips it.
* Expo docs could not be fetched in this session; Reanimated/worklets usage follows the installed 4.7.1 / 0.13.0 typings.
* `expo-speech` is still listed in `package.json` (unused, never imported); remove with `npx expo install` tooling when convenient.
* Crossing-alert notification copy ("Good time to buy") is unchanged from 2.0.2.

## 2.1.1 localization

Goal: switching among the 14 locale files leaves no Hebrew (or previous-language) text on screen. Audited `src/` and `App.tsx`
(every screen, component, notification path, and all state that holds text).

**Found and changed**

* **Nabi bubble header** was hardcoded `🦉 Nabi · נבי` (Hebrew in every language). It now uses `t('tabNabi')`.
* **Nabi in-flight reply race:** a reply still being "typed" when the language changed (or "New chat" was tapped) was appended
  afterwards in the old language, and `busy` could stay stuck. A per-chat `epoch` ref now drops stale replies, and both the
  language-change reset and "New chat" clear `busy`.
* **Maps search query** was a fixed Hebrew/English string (`צ'יינג' near me`). New key `mapsExchangeQuery` (added to all 14
  locale files); `MapsButton` passes `t('mapsExchangeQuery')` to `openExchangeMap(query)`.
* **Settings language list** showed English language names and an English "RTL" tag under every row. Rows now show only the
  native name (the usual picker convention).
* **Notification action button** ("I converted") was a hardcoded English string registered once at startup. It is now
  `t('iConverted')`; `configureNotifications(lang)` is re-run on every language change (effect in `AppContext`) and from the
  background task with the saved language.
* **Obsession spoken line** previously stored translated *and number-formatted* vars in state. State now holds only the tapped
  target id; the line (`t()` + `fmtRate`/`fmtSigned` with the current locale) is rebuilt on every render.

**Checked, no change needed:** tab bar, Home/Convert/Charts/Settings headers, chips, range pills, pickers/modals, error/empty
states, charts and date/number formatting (all `t()` / `locale`), HoppyAdvisor tips and obsessed line (derived with the current
`lang` each render), alert-time card, daily/crossing notification text (`makeT(lang)`, rescheduled on language change).
Hebrew/other-script words left in `src/nabi/engine.ts` are intent/currency matching vocabulary only and are never displayed.
No Hebrew remains in non-Hebrew locale files. Remaining Latin text is brand or source names (Money Hop, Hoppy, Nabi,
Frankfurter, open.er-api.com) and a few genuine cognates (e.g. "Home", "Charts", "Version").

**Known limitation:** currency names come from `Intl.DisplayNames`; on a JS engine without it they fall back to the English
table in `utils/currencies.ts`. `app.json` strings (app name, Android channel name "Money Hop") are brand names and are not
runtime-localized.

**Verification:** `npx tsc --noEmit` clean; `npm run test:logic` passes (machine, ring, stats, nabi); ESLint clean on the touched
files. Not run on a device/emulator.
