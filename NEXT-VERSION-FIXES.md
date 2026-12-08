
## Added Dec 6, 2026 (Noam, t747u)
- Battery optimization page + whole app: stop auto-asking for permissions (battery optimization exemption etc.) every launch.
  Ask ONCE. Add a "don't ask again" checkbox so it never re-prompts for battery access renewal.
  Persist the choice (AsyncStorage); only re-show if the user opens it manually from settings.

## Added Dec 7, 2026 (Noam, t751u)
- Add a clear disclaimer: "זה לא ייעוץ משפטי ולא ייעוץ השקעות" (and translations) — on Navi chat, Obsession mode recommendations/targets, and in About/settings. Must switch with app language.

## Added Dec 7, 2026 (Noam, t752u) — screenshots: app graph showed 3.2856 dated Dec 4 while Google showed 3.31 live on Dec 7
- Rates must be LIVE and accurate always (not daily/ECB-style lagging data that skips weekends/days).
- Switch to a live intraday USD/ILS source (with fallback), refresh on open + periodically; graph's last point = today's live rate.
- Show "updated at HH:MM" on rate. Compare against Google/Morningstar before release.
