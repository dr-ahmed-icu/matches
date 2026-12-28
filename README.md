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

The sources carry no broadcasting data; the channel per match comes from `CHANNELS` in
`scripts/refresh.py` (beIN for the Premier League, LaLiga, Ligue 1 and the UEFA club
competitions; STARZPLAY for Serie A; ON Sport for the Egyptian Premier League).

## Watch button

Every match with a known broadcaster gets a «شاهد» button that opens the broadcaster's own
page or app (`WATCH` in `app.js`):

| Channel | Opens | Android package |
| --- | --- | --- |
| beIN | https://www.beinsports.com/ar-mena | ptv.bein.mena (beIN CONNECT) |
| STARZPLAY | https://starzplay.com/ar | com.parsifal.starz |
| أون سبورت | the match's live-stream page on كورة بلس; when koraplus has not published one the row says «البث لسه مش منشور» and carries no button | — |

كورة بلس (koraplus.com) is ON Sport's own digital platform: its «من نحن» says it is published by
the United Media Services Company, ON Sport's app listing calls it «المنصة الرقمية الرائدة للشبكة»,
and its live articles embed the player. `scripts/refresh.py` only stores `watch` for a fixture when
it finds that fixture's live-stream article (team names in the slug) **and** the page really carries
the Brightcove player. No live page means no button and no badge for that match: a link to a stats
page would leave the viewer hunting for the stream.

A match with no known channel gets no button.

## Free badge

«بث مجاني» marks only competitions with a free official stream, confirmed on the rights holder's
own site: the Egyptian Premier League (كورة بلس, on the matches it streams) and the FIFA World
Cup African qualifiers (FIFA+). Everything else on the board is behind a paid subscription and carries no badge.

## Reminder

«ذكّرني» stores the match in `localStorage` and fires 15 minutes before kick-off:

- web: a notification through the service worker (permission asked on the first tap); it fires
  while the app is open, and a closed tab cannot notify without a push server.
- Android: `MatchesNative` (ReminderBridge) sets an AlarmManager alarm, so the notification
  arrives with the app closed. The alarm is re-armed on every app open, which also covers a
  phone restart.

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
