# Money Hop 🐰💱

A polished, cross-platform currency app (Android, iOS, web) built with **Expo SDK 58 / React Native 0.88 / React 19 / TypeScript (strict)**.
Your guide is **Hoppy**, a fluffy grey rabbit advisor in a 3D-film style: cream muzzle, electric-blue cheek tufts and fringe, blue eyes, a navy top hat with a gold band, a navy three-piece suit with a gold tie and a gold coin lapel pin, and brown shoes.

> Hoppy is an **original character** created for this app. The artwork lives in `assets/mascot/`.

## Features

- **Home**: Hoppy with a speech bubble, and a hero card showing *1 featured currency = X home currency* (default `1 USD = X ILS`). It shows today's change (▲ green / ▼ red, absolute and %), a 30-day sparkline and a list of every currency valued in your home currency with daily change. Tap a row to make it the featured currency. Pull to refresh (or use the ↻ button on web).
- **Converter**: custom numeric keypad (physical keyboard on web too), from/to selectors, animated swap button, instant result, and a quick grid converting the amount into 8 popular currencies.
- **Charts**: pick any pair, ranges 1W / 1M / 6M / 1Y, and a hand-built SVG area chart (`react-native-svg`, monotone curve, gradient fill). The line is green if the period went up and red if it went down. Shows low / high / average / change stats. Touch and drag to inspect a date (mouse hover on web).
- **Settings**: language, home and featured currency, mascot voice on/off, about, data source, disclaimer and manual refresh.
- **14 languages** with full UI translation (`src/i18n`): English, Hebrew (RTL), Arabic (RTL), Japanese, Chinese (Simplified), Spanish, French, Russian, German, Italian, Portuguese, Korean, Hindi and Turkish. The app starts in the device language (via `expo-localization`) when supported, otherwise English. RTL switches **instantly without a restart**: layout uses the `direction` style on the root view (and `dir` on the web `<html>`). Numbers and dates use `Intl.NumberFormat` / `Intl.DateTimeFormat`. Currency names use `Intl.DisplayNames`, with an English fallback table.
- **Hoppy the advisor**: a small 2D cut-out rig built on React Native's `Animated` API (native driver on iOS/Android, no extra native deps). He is always alive: he breathes (scaleY from the feet), bobs slowly, sways about 1.5° and has a soft ground shadow that shrinks as he rises. There are four poses (`idle`, `wave`, `point`, `hat`), and switching between them crossfades in about 300 ms with a small settle. **Wave**: the separate paw layer swings around the wrist 3–4 times with sinusoidal easing while he leans into the wave. **Point**: an anticipation step back, then a springy lunge toward the speech bubble, then a little "tap tap" bounce. **Hat tip**: the lifted-hat layer tips back around the wrist and springs down while he gives a small bow. In RTL the whole stacked rig is mirrored. The OS *Reduce motion* setting turns off idle and action motion. Poses cycle wave → point → hat → idle every 8 s and on tap. Each language has 11+ tips, and some phrases use live data (e.g. "USD is up 0.17% today against ILS 📈"). One tip always reminds you that nothing is financial advice. Text-to-speech uses `expo-speech` in the current language (`he-IL`, `en-US`, `ja-JP`, …). It is on by default on native and off on web, with a 🔊/🔇 toggle on the bubble.
- **Intro**: the native splash is held with `expo-splash-screen` until settings and cache load. Then a ~2.3 s in-app intro plays: Hoppy hops in, waves, tips his hat, and the "Money Hop 🪙✨" title appears.
- **Offline-first**: the last response is cached in AsyncStorage. When offline, cached rates are shown with an "Offline" badge and a "last updated" time. Data refreshes on launch and when the app returns to the foreground if it is older than 12 h. Loading uses skeletons, and errors show a retry button. Network failures never crash the app.
- **Design**: a dark navy (#041C34) → emerald gradient, gold (#E8B84A) accents, glassy rounded cards, press animations and haptics (native only). On wide screens content is centered (max-width 520).

## Data sources

| Purpose | Source |
| --- | --- |
| Latest rates + 1-year daily history (base USD) | [Frankfurter](https://frankfurter.dev) — `api.frankfurter.dev/v1`, falls back to `api.frankfurter.app`. Data: **European Central Bank** reference rates (business days). |
| Fallback latest rates + extra currencies (AED, SAR, TWD, VND, EGP, ARS, UAH) | [open.er-api.com](https://open.er-api.com/v6/latest/USD) |

A single history request (~100 KB) powers the hero card, daily changes ("today" = latest business day vs the previous one), sparklines and every chart range. Extra currencies from open.er-api.com have no history, so they show no daily change.

**Rates are informational only and are not financial advice.**

## Project structure

```
App.tsx                 root: providers, background, tab state, intro, splash handling
src/api/rates.ts        fetching (with fallbacks), caching, derived helpers
src/state/AppContext.tsx settings persistence, rates state, refresh logic, RTL flag
src/i18n/               language list + 14 locale files (en.ts defines the string type)
src/components/         Mascot, HoppyAdvisor, SpeechBubble, LineChart, Sparkline, CurrencyPicker, TabBar, Intro, …
src/screens/            HomeScreen, ConvertScreen, ChartsScreen, SettingsScreen
src/theme/              colors, gradients, radii
src/utils/              formatting, currencies + flags, haptics, speech, storage, phrases
assets/mascot/          Hoppy artwork (original character). Every file uses the same 538×900 transparent canvas
                        (same scale, same feet baseline), so layers stack exactly:
                          idle.png, point.png            full poses
                          wave.png + wave_paw.png        waving body + paw layer (pivot 93.8, 549.8)
                          hat.png  + hat_top.png         hat-tip body + lifted-hat layer (pivot 97.8, 379.9)
                          wave_full.png, hat_full.png    single-image fallbacks (e.g. Settings → About)
art-source/v2/          source renders, rig.json (layer pivots) and the layer-split scripts
```

Tab buttons have the test IDs `tab-home`, `tab-convert`, `tab-charts` and `tab-settings`.

## Running

```bash
npm install
npx expo start          # then press a (Android), i (iOS) or w (web)
npm run web             # web dev server
```

Quality checks:

```bash
npx tsc --noEmit        # type check (strict)
npx expo lint           # ESLint
npx expo-doctor         # dependency / config diagnostics
```

## Building

### Android APK (local)

```bash
npx expo prebuild --platform android      # generates ./android (Continuous Native Generation)
cd android
./gradlew assembleRelease                 # APK → android/app/build/outputs/apk/release/app-release.apk
```

The default release build is signed with the debug keystore, which is fine for sideloading and testing. For Play Store distribution, configure your own signing key (or use EAS Build). Do not edit `android/` by hand; configure native behavior in `app.json`.

### Web (static)

```bash
npx expo export --platform web            # output in ./dist — host on any static server
npx serve dist                            # optional local preview
```

## License

See [LICENSE](LICENSE). The Hoppy character and artwork are original to this project.
