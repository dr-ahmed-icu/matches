# الماتشات

ماتشات النهاردة والأسبوع اللي جاي، بتوقيت القاهرة. تطبيق ويب (PWA) وأبلكيشن أندرويد.

- الموقع: https://dr-ahmed-icu.github.io/matches/
- أبلكيشن أندرويد: https://github.com/dr-ahmed-icu/matches/releases/latest

## What it shows

- **المحلية**: الدوري المصري، الأهلي والزمالك وبيراميدز وباقي الفرق المصرية في البطولات الأفريقية، ومنتخب مصر.
- **العالمية**: الدوري الإنجليزي والإسباني والإيطالي والألماني والفرنسي، ودوري أبطال أوروبا، والبطولات الدولية اللي شغالة (تصفيات كأس الأمم، كأس العالم، الودّيات).
- كل التوقيتات بتوقيت القاهرة. النتايج المباشرة بتتحدث من المصدر كل دقيقة لما يكون فيه ماتش شغال.

## Where the data comes from

| Source | Covers | Terms / limits |
| --- | --- | --- |
| ESPN scoreboard JSON (no key) | European leagues, Champions League, CAF club cups, international tournaments | Public JSON endpoints, live scores. Undocumented and can change without notice; the app shows an explicit "no data" state when a request fails. |
| [SportStatsAPI](https://sportstatsapi.com) free plan | Egyptian Premier League (not carried by ESPN) | Non-commercial use with a visible credit link. Free plan: 100 requests/day until 31 Dec 2026, then 30/day with matches only 3 days back to 3 days ahead and no live scores. Data is up to 15 minutes old. |

No broadcasting-channel data exists in either source, so the app does not show one.

## How it is built

- `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `icons/` — the site.
- `data/matches.json` — the fixtures file the app reads; rebuilt by `.github/workflows/refresh.yml`
  every 10 minutes (today + tomorrow) and every 6 hours (full 10-day window).
- `data/teams-ar.json` — Arabic club names; anything missing falls back to the source name.
- `scripts/refresh.py` — the fetcher. `SPORTSTATS_KEY` comes from the Actions secret of the same name.
- `scripts/build.py` — stamps the shell hash into `version.json` and the asset URLs.
- `android/` — a WebView shell that bundles the whole site in `assets/www`, built and signed in CI.

## Rebuilding the APK

Push a change under `android/`, or run the `android` workflow by hand. The signed release is
attached to a release tagged `apk-<web build id>`; the build id is also the app's version name.
