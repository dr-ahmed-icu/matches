/* الماتشات — a small fixtures board.
   data/matches.json is baked every few minutes by the repo's refresh workflow.
   Matches that are live right now are re-read from ESPN directly so the score on
   screen is the score on the pitch, not the one from the last bake. */
(() => {
  const V = '__V__';
  const ESPN_SLUG = {
    700: 'eng.1', 740: 'esp.1', 730: 'ita.1', 720: 'ger.1', 710: 'fra.1',
    775: 'uefa.champions', 2391: 'caf.champions', 18000: 'caf.confed',
    3908: 'caf.nations', 8315: 'caf.nations_qual', 790: 'fifa.worldq.caf',
    606: 'fifa.world', 3922: 'fifa.friendly', 2395: 'uefa.nations',
  };
  const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const $ = (s) => document.querySelector(s);
  const list = $('#list'), notice = $('#notice'), stamp = $('#stamp'), todayEl = $('#today');

  const state = { data: null, filter: 'all', lastOk: null, liveStale: false, offline: false };

  const cairo = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const hhmm = (d) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  const ymd = (s) => cairo(new Date(s));
  const dayLabel = (key) => {
    const t = cairo(new Date()), t1 = cairo(new Date(Date.now() + 864e5)), tm = cairo(new Date(Date.now() - 864e5));
    if (key === t) return 'النهاردة';
    if (key === t1) return 'بكرة';
    if (key === tm) return 'امبارح';
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12));
    return DAYS[dt.getUTCDay()] + ' ' + d + ' ' + MONTHS[m - 1];
  };
  const initials = (t) => {
    if (t.abbr) return t.abbr.slice(0, 3);
    const w = (t.ar || t.name || '').trim().split(/\s+/);
    return (w[0] || '').replace(/^ال/, '').slice(0, 2) || (w[0] || '').slice(0, 2);
  };
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function statusLine(m) {
    if (m.state === 'postponed') return { cls: '', text: 'مؤجلة' };
    if (m.state === 'canceled') return { cls: '', text: 'ملغاة' };
    if (m.state === 'in') return { cls: 'live', text: 'مباشر' + (m.minute ? ' ' + m.minute + '′' : '') };
    if (m.state === 'post') return { cls: '', text: 'انتهت' };
    return { cls: '', text: hhmm(new Date(m.kickoff)) };
  }

  function render() {
    if (!state.data) return;
    const ms = state.data.matches.filter((m) => state.filter === 'all' || (state.filter === 'local' ? m.local : !m.local));
    const groups = new Map();
    for (const m of ms) {
      const k = ymd(m.kickoff);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    }
    if (!groups.size) {
      list.innerHTML = '<div class="empty"><span class="big">⚽</span>مفيش ماتشات في الفترة دي</div>';
      return;
    }
    const out = [];
    const todayKey = cairo(new Date());
    const keys = [...groups.keys()].sort();
    const order = keys.filter((k) => k >= todayKey).concat(keys.filter((k) => k < todayKey).reverse());
    for (const k of order) {
      const arr = groups.get(k);
      const isToday = k === cairo(new Date());
      out.push('<section class="day' + (isToday ? ' today' : '') + '"><h2>' + dayLabel(k) + '</h2><span class="n">' + arr.length + ' ماتش</span></section>');
      for (const m of arr) {
        const st = statusLine(m);
        const hasScore = (m.state === 'in' || m.state === 'post') && m.home.score != null && m.away.score != null;
        const hs = hasScore ? Number(m.home.score) : null, as = hasScore ? Number(m.away.score) : null;
        const hCls = hasScore && hs > as ? ' win' : hasScore && hs < as ? ' lose' : '';
        const aCls = hasScore && as > hs ? ' win' : hasScore && as < hs ? ' lose' : '';
        const delayNote = m.state === 'in' && m.delay ? '<div class="footnote">النتيجة متأخرة حوالي ' + m.delay + ' دقيقة</div>' : '';
        out.push('<article class="match' + (st.cls === 'live' ? ' live' : '') + '" data-id="' + esc(m.id) + '">' +
          '<div class="m-top"><span class="comp">' + esc(m.league) + (m.channel ? '<span class="chan">' + esc(m.channel) + '</span>' : '') + '</span>' +
          '<span class="when ' + st.cls + '">' + (st.cls === 'live' ? '<i class="pulse"></i>' : '') + esc(st.text) + '</span></div>' +
          '<div class="team' + hCls + '"><span class="badge" style="background:hsl(' + hue(m.home.name) + ' 42% 38%)">' + esc(initials(m.home)) + '</span><span class="name">' + esc(m.home.ar || m.home.name) + '</span><span class="sc">' + (hasScore ? hs : '') + '</span></div>' +
          '<div class="team' + aCls + '"><span class="badge" style="background:hsl(' + hue(m.away.name) + ' 42% 38%)">' + esc(initials(m.away)) + '</span><span class="name">' + esc(m.away.ar || m.away.name) + '</span><span class="sc">' + (hasScore ? as : '') + '</span></div>' +
          delayNote + '</article>');
      }
    }
    if (!groups.has(todayKey) && keys.some((k) => k > todayKey)) {
      out.unshift('<div class="daynote">مفيش ماتشات النهاردة في الدوريات اللي بتتابعها — اللي جاي تحت</div>');
    }
    list.innerHTML = out.join('');
    stamp.textContent = state.lastOk ? 'آخر تحديث ' + hhmm(state.lastOk) : '';
    if (ms.some((m) => m.state === 'in')) stamp.textContent += ' · في ماتشات شغالة دلوقتي';
  }

  function setNotice() {
    const bits = [];
    if (state.offline) bits.push('مفيش نت — دي آخر نسخة نزلت' + (state.lastOk ? ' الساعة ' + hhmm(state.lastOk) : ''));
    if (state.liveStale) bits.push('تعذّر تحديث نتايج الماتشات الشغالة، الرقم اللي على الشاشة ممكن يكون قديم');
    notice.hidden = !bits.length;
    notice.textContent = bits.join(' · ');
  }

  async function getJSON(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 9000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  async function load(showSpin) {
    if (showSpin) $('#refresh').classList.add('spin');
    try {
      const d = await getJSON('./data/matches.json?t=' + Date.now());
      if (d && Array.isArray(d.matches)) {
        state.data = d; state.lastOk = new Date(); state.offline = false;
        try { localStorage.setItem('matches-v1', JSON.stringify({ at: Date.now(), data: d })); } catch (e) {}
      }
    } catch (e) {
      state.offline = true;
      if (!state.data) {
        try {
          const p = JSON.parse(localStorage.getItem('matches-v1') || 'null');
          if (p) { state.data = p.data; state.lastOk = new Date(p.at); }
        } catch (e2) {}
      }
    } finally {
      $('#refresh').classList.remove('spin');
      setNotice(); render();
      if (state.data) liveTick();
    }
  }

  async function liveTick() {
    const live = state.data.matches.filter((m) => m.state === 'in' && m.src === 'espn' && ESPN_SLUG[m.league_id]);
    if (!live.length) { state.liveStale = false; setNotice(); return; }
    const slugs = [...new Set(live.map((m) => ESPN_SLUG[m.league_id]))];
    const days = [cairo(new Date(Date.now() - 864e5)).replace(/-/g, ''), cairo(new Date()).replace(/-/g, ''), cairo(new Date(Date.now() + 864e5)).replace(/-/g, '')];
    let ok = false;
    for (const slug of slugs) {
      for (const d of days) {
        try {
          const j = await getJSON('https://site.api.espn.com/apis/site/v2/sports/soccer/' + slug + '/scoreboard?dates=' + d, 7000);
          for (const e of j.events || []) {
            const m = state.data.matches.find((x) => x.id === 'e' + e.id);
            if (!m) continue;
            const c = (e.competitions || [{}])[0];
            const st = (c.status || {}).type || {};
            if (st.name === 'STATUS_POSTPONED') m.state = 'postponed';
            else if (st.state) m.state = st.state;
            m.minute = ((c.status || {}).displayClock || '').replace("'", '') || null;
            for (const t of c.competitors || []) {
              const side = t.homeAway;
              if (m[side] && t.score != null) m[side].score = t.score;
            }
            ok = true;
          }
        } catch (e) {}
      }
    }
    state.liveStale = !ok;
    setNotice(); render();
  }

  $('#refresh').addEventListener('click', () => load(true));
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach((x) => { x.classList.remove('is-on'); x.setAttribute('aria-selected', 'false'); });
    b.classList.add('is-on'); b.setAttribute('aria-selected', 'true');
    state.filter = b.dataset.filter; render();
  }));
  window.addEventListener('online', () => { state.offline = false; setNotice(); load(false); });
  window.addEventListener('offline', () => { state.offline = true; setNotice(); });

  const now = new Date();
  const wd = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long' }).format(now);
  todayEl.textContent = wd + ' · ' + new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' }).format(now);

  load(false);
  setInterval(() => load(false), 5 * 60 * 1000);
  setInterval(liveTick, 60 * 1000);
  setInterval(() => { if (state.data) render(); }, 60 * 1000);

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js?v=' + V).catch(() => {});
})();
