#!/usr/bin/env python3
"""Build data/matches.json for the matches app.

Two sources:
  * ESPN's public scoreboard JSON (no key) for the European leagues, the Champions
    League, CAF club competitions and international tournaments.
  * SportStatsAPI (free plan, key in SPORTSTATS_KEY) for the Egyptian Premier League,
    which ESPN does not carry.

Modes:
  --mode schedule   full window (default 10 days ahead, 1 day back)
  --mode live       today + tomorrow only, cheap enough to run every 10 minutes

The Egyptian league call is skipped in live mode unless a match from it is inside
its kickoff window, which keeps the free plan's daily quota intact.
"""
import argparse, json, os, re, sys, time, urllib.request, urllib.error, datetime, hashlib, pathlib
from urllib.parse import unquote

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
UA = "Mozilla/5.0 (Linux; Android 14) matches-app/1.0"

# ESPN league id -> (Arabic name, group). group: international | caf | intl
LEAGUES = {
    700:   ("الدوري الإنجليزي", "international"),
    740:   ("الدوري الإسباني", "international"),
    730:   ("الدوري الإيطالي", "international"),
    720:   ("الدوري الألماني", "international"),
    710:   ("الدوري الفرنسي", "international"),
    775:   ("دوري أبطال أوروبا", "international"),
    2391:  ("دوري أبطال أفريقيا", "caf"),
    18000: ("كأس الكونفدرالية الأفريقية", "caf"),
    3908:  ("كأس الأمم الأفريقية", "intl"),
    8315:  ("تصفيات كأس الأمم الأفريقية", "intl"),
    790:   ("تصفيات كأس العالم - أفريقيا", "intl"),
    606:   ("كأس العالم", "intl"),
    3922:  ("مباراة دولية", "intl"),
    2395:  ("دوري الأمم الأوروبية", "intl"),
}
# who holds the MENA rights for 2026-27, checked on the rights holders' own pages:
# beIN SPORTS (Premier League to 2028, LaLiga, Ligue 1, UEFA club competitions to 2027),
# STARZPLAY (Serie A), ON Sports (Egyptian Premier League). Anything not verified stays blank.
CHANNELS = {
    "الدوري الإنجليزي": "beIN",
    "الدوري الإسباني": "beIN",
    "الدوري الفرنسي": "beIN",
    "دوري أبطال أوروبا": "beIN",
    "الدوري الإيطالي": "STARZPLAY",
    "الدوري المصري": "أون سبورت",
}
EGYPT_CLUBS = {
    "al ahly", "zamalek", "pyramids", "pyramids fc", "al masry", "ismaily", "enppi",
    "ceramica cleopatra", "national bank egypt", "el gouna", "wadi degla",
    "ghazl el mahallah", "modern sport", "smouha", "petrojet", "zed", "el gaish",
    "al ittihad", "al qanah", "arab contractors", "asyut petroleum", "abu qir semad",
    "haras el hodoud", "pharco", "aswan", "baladeyet el mahalla", "el sekka el hadid",
}
CAIRO = datetime.timezone(datetime.timedelta(hours=2))


def get(url, headers=None, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code} {url}"
            if e.code in (429, 500, 502, 503):
                time.sleep(2 + i * 3); continue
            raise SystemExit(last)
        except Exception as e:
            last = f"{type(e).__name__}: {e} ({url})"
            time.sleep(2 + i * 2)
    raise SystemExit(last)


def espn_day(day):
    """All soccer events ESPN has for one date, filtered to our leagues."""
    d = get("https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=" + day.strftime("%Y%m%d"))
    out = []
    for e in d.get("events", []):
        uid = e.get("uid", "")
        try:
            lid = int(uid.split("l:")[1].split("~")[0])
        except Exception:
            continue
        if lid not in LEAGUES:
            continue
        c = (e.get("competitions") or [{}])[0]
        comp = {"home": None, "away": None}
        for t in c.get("competitors", []):
            side = t.get("homeAway")
            if side in comp:
                comp[side] = {"name": (t.get("team") or {}).get("displayName") or "",
                              "abbr": (t.get("team") or {}).get("abbreviation") or "",
                              "score": t.get("score")}
        if not comp["home"] or not comp["away"]:
            continue
        st = ((c.get("status") or {}).get("type") or {})
        state = st.get("state") or "pre"
        name = st.get("name") or ""
        if name in ("STATUS_POSTPONED",):
            state = "postponed"
        elif name in ("STATUS_CANCELED", "STATUS_CANCELLED"):
            state = "canceled"
        minute = (c.get("status") or {}).get("displayClock") or ""
        out.append({
            "id": "e" + str(e.get("id")),
            "src": "espn",
            "league": LEAGUES[lid][0],
            "group": LEAGUES[lid][1],
            "league_id": lid,
            "home": comp["home"], "away": comp["away"],
            "kickoff": e.get("date"),
            "state": state,
            "status_text": st.get("shortDetail") or st.get("detail") or "",
            "minute": minute.rstrip("'") or None,
        })
    return out


def ssa_egypt(date_from, date_to):
    """Egyptian Premier League fixtures. Never fatal: from 1 Jan the free plan only
    allows 3 days either side, and a refusal must not take the European half down
    with it."""
    key = os.environ.get("SPORTSTATS_KEY", "").strip()
    if not key:
        return None
    url = ("https://api.sportstatsapi.com/api/v1/soccer/matches?league_id=l2q"
           f"&date_from={date_from}&date_to={date_to}&limit=100")
    try:
        d = get(url, {"Authorization": "Bearer " + key})
    except SystemExit as e:
        print(f"warn: sportstatsapi: {e}", file=sys.stderr)
        return None
    out = []
    for m in d.get("data", []):
        st = (m.get("status") or "").upper()
        state = "pre"
        if st in ("FT", "AET", "PEN", "FINISHED", "ENDED"):
            state = "post"
        elif m.get("status_code") in ("live", "inplay", "playing") or (m.get("minute") not in (None, "")):
            state = "in"
        out.append({
            "id": "s" + str(m.get("code")),
            "src": "ssa",
            "league": "الدوري المصري",
            "group": "local",
            "league_id": "l2q",
            "home": {"name": (m.get("home_team") or {}).get("name") or "",
                     "abbr": "", "score": (m.get("home_team") or {}).get("score")},
            "away": {"name": (m.get("away_team") or {}).get("name") or "",
                     "abbr": "", "score": (m.get("away_team") or {}).get("score")},
            "kickoff": m.get("start_at"),
            "state": state,
            "status_text": st,
            "minute": m.get("minute"),
        })
    return out


def load_names():
    p = DATA / "teams-ar.json"
    if p.exists():
        return json.loads(p.read_text("utf-8"))
    return {}


def arabic(name, names):
    return names.get(name.strip()) or name


# ---------- كورة بلس: صفحة الماتش على منصة أون سبورت ----------
# كورة بلس هي المنصة الرقمية لشبكة أون سبورت (صفحة التطبيق الرسمية على جوجل بلاي بتقولها،
# وصفحة «من نحن» بتقول إنها تصدر عن المتحدة للخدمات الإعلامية). صفحة كل ماتش عندها لينك
# فيه اسم الفريقين، فبنطابق الأسماء العربية على اللينك بدل ما نخمّن.
KORA = "https://koraplus.com/"
DIACRITICS = re.compile("[\u064B-\u0652\u0670\u0640]")


def ascii_url(url):
    """اللينكات العربية لازم تتشفّر قبل الطلب، وإلا urllib بيرمي UnicodeEncodeError."""
    return urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%")


def get_text(url, tries=2):
    for i in range(tries):
        try:
            req = urllib.request.Request(ascii_url(url), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception:
            if i == tries - 1:
                return ""
    return ""


def norm_ar(s):
    s = DIACRITICS.sub("", s or "")
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ى", "ي"), ("ة", "ه"), ("ؤ", "و"), ("ئ", "ي")):
        s = s.replace(a, b)
    return re.sub(r"[^\u0600-\u06FFA-Za-z0-9]+", "", s)


def kora_live_candidates():
    """صفحات «بث مباشر» اللي كورة بلس منزّلاها، من الرئيسية وصفحة المباريات.

    بناخد صفحات المقالات اللي في لينكها «بث مباشر» بس، ونطابق أسماء الفرق.
    """
    seen = {}
    for page in (KORA, KORA + "matches"):
        html = get_text(page)
        if not html:
            continue
        for path in set(re.findall(r'href="(/article/[^"]+)"', html)):
            path = unquote(path)
            parts = path.split("/")
            if len(parts) < 3 or not parts[2].isdigit():
                continue
            slug = parts[-1]
            norm = norm_ar(slug)
            if "بثمباشر" not in norm:
                continue
            aid = int(parts[2])
            seen[aid] = ("https://koraplus.com" + path, norm, {norm_ar(t) for t in slug.split("-") if t})
    return [(aid,) + v for aid, v in sorted(seen.items(), reverse=True)]


def has_player(url):
    """الصفحة فيها مشغل الفيديو فعلاً؟ (Brightcove هو مشغل كورة بلس)"""
    html = get_text(url)
    return "players.brightcove.net" in html


def find_kora_live(candidates, m):
    """أحدث صفحة بث مباشر فيها اسم الفريقين، أو فاضي لو مفيش."""
    h = norm_ar(m["home"].get("ar") or m["home"]["name"])
    a = norm_ar(m["away"].get("ar") or m["away"]["name"])
    if not h or not a or h == a:
        return ""

    def hit(name, slug, tokens):
        # الأسماء القصيرة (زي «زد») بنطابقها كلمة كاملة، والطويلة كجزء من اللينك
        return name in tokens if len(name) < 4 else name in slug

    for aid, url, slug, tokens in candidates:
        if hit(h, slug, tokens) and hit(a, slug, tokens):
            if has_player(url):
                return ascii_url(url)
    return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["schedule", "live"], default="schedule")
    ap.add_argument("--ahead", type=int, default=10)
    ap.add_argument("--back", type=int, default=1)
    args = ap.parse_args()

    now = datetime.datetime.now(datetime.timezone.utc)
    today = now.astimezone(CAIRO).date()
    back = 1 if args.mode == "live" else args.back
    ahead = 1 if args.mode == "live" else args.ahead

    matches = []
    for i in range(-back, ahead + 1):
        day = today + datetime.timedelta(days=i)
        try:
            matches.extend(espn_day(day))
        except SystemExit as e:
            print(f"warn: espn {day}: {e}", file=sys.stderr)

    # Egyptian league: only inside the window, and in live mode only when a match
    # from yesterday or today is (or should be) under way.
    old = {}
    p = DATA / "matches.json"
    if p.exists():
        try:
            old = {m["id"]: m for m in json.loads(p.read_text("utf-8")).get("matches", [])}
        except Exception:
            old = {}
    want_egypt = args.mode == "schedule"
    if args.mode == "live":
        for m in old.values():
            if m.get("src") != "ssa":
                continue
            try:
                ko = datetime.datetime.fromisoformat(m["kickoff"].replace("Z", "+00:00"))
            except Exception:
                continue
            if now - datetime.timedelta(hours=1) <= ko <= now + datetime.timedelta(hours=3):
                want_egypt = True
                break
    if want_egypt:
        # stay inside the free plan's window so the call never fails outright
        got = ssa_egypt(today - datetime.timedelta(days=1), today + datetime.timedelta(days=3))
        if got:
            matches.extend(got)

    # live mode keeps yesterday's scheduled rows that it did not refetch
    if args.mode == "live":
        seen = {m["id"] for m in matches}
        for mid, m in old.items():
            if mid in seen:
                continue
            try:
                ko = datetime.datetime.fromisoformat(m["kickoff"].replace("Z", "+00:00"))
            except Exception:
                continue
            if ko >= now - datetime.timedelta(hours=30):
                matches.append(m)

    names = load_names()
    for m in matches:
        m["home"]["ar"] = arabic(m["home"]["name"], names)
        m["away"]["ar"] = arabic(m["away"]["name"], names)
        h, a = m["home"]["name"].strip().lower(), m["away"]["name"].strip().lower()
        if m["group"] == "local":
            m["local"] = True
        elif m["group"] == "caf":
            m["local"] = h in EGYPT_CLUBS or a in EGYPT_CLUBS
        elif m["group"] == "intl":
            m["local"] = h == "egypt" or a == "egypt"
        else:
            m["local"] = False
        # sportstatsapi is up to 15 minutes behind; ESPN is live
        m["delay"] = 15 if m["src"] == "ssa" else 0
        m["channel"] = CHANNELS.get(m["league"])

    # الدوري المصري: لينك صفحة البث المباشر اللي فيها المشغل. لو مفيش صفحة بث للماتش
    # مبنحطش لينك خالص، والتطبيق بيخفي الزر بدل ما يوديه على صفحة إحصائيات.
    egypt = [m for m in matches if m.get("league") == "الدوري المصري"]
    if egypt:
        cands = kora_live_candidates()
        for m in egypt:
            url = find_kora_live(cands, m)
            if url:
                m["watch"] = url

    matches.sort(key=lambda m: (m.get("kickoff") or "", m.get("id") or ""))
    first_day = (matches[0]["kickoff"][:10] if matches else today.isoformat())
    last_day = (matches[-1]["kickoff"][:10] if matches else today.isoformat())
    payload = {
        "generated_at": now.isoformat().replace("+00:00", "Z"),
        "window": {"from": first_day, "to": last_day},
        "count": len(matches),
        "matches": matches,
    }
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "matches.json").write_text(json.dumps(payload, ensure_ascii=False, indent=0), "utf-8")
    print(f"{args.mode}: {len(matches)} matches -> data/matches.json")


if __name__ == "__main__":
    main()
