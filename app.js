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

  const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ICON_BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 1 0-14 0v5l-2 2v1h18v-1l-2-2z"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
  const ICON_TV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M8 4l4 4 4-4"/></svg>';

  /* ---------- القناة الناقلة: زر «شاهد» ---------- */
  // اللينك الرسمي لكل ناقل، متأكد منه على موقع الناقل نفسه. أي قناة مش متأكد منها بتفضل من غير زر.
  const WATCH = {
    'beIN': { label: 'beIN CONNECT', url: 'https://www.beinsports.com/ar-mena', pkg: 'ptv.bein.mena' },
    'STARZPLAY': { label: 'STARZPLAY', url: 'https://starzplay.com/ar', pkg: 'com.parsifal.starz' },
    'أون سبورت': { label: 'كورة بلس', url: 'https://koraplus.com/', pkg: '' },
  };
  // مسابقات ليها بث رسمي مجاني من صاحب الحق، متأكد منها بمصدر رسمي
  const FREE = {
    'الدوري المصري': { via: 'كورة بلس' },
    'تصفيات كأس العالم - أفريقيا': { via: 'FIFA+', url: 'https://www.plus.fifa.com/' },
  };
  // كورة بلس مالها قسم «بث مباشر» منفصل (‎/live و /matches/live بيرجعوا 404)، فأقرب قسم
  // فيه لينكات البث هو صفحة مباريات اليوم
  const KORA_MATCHES = 'https://koraplus.com/matches';

  function watchFor(m) {
    if (m.league === 'تصفيات كأس العالم - أفريقيا') return { label: 'FIFA+', url: FREE[m.league].url, pkg: '' };
    // الدوري المصري: صفحة البث المباشر لو موجودة، وإلا قسم مباريات كورة بلس اللي فيه لينكات البث.
    // صفحة الإحصائيات مش وجهة، وكل ماتش مصري لازم يبقى ليه زر.
    if (m.league === 'الدوري المصري') {
      return { label: 'كورة بلس', url: m.watch || KORA_MATCHES, pkg: '' };
    }
    const c = WATCH[m.channel];
    return c ? { label: c.label, url: c.url, pkg: c.pkg } : null;
  }

  /* ---------- التنبيه قبل الماتش بربع ساعة ---------- */
  const REM_KEY = 'matches-reminders-v1';
  const FIRED_KEY = 'matches-reminders-fired-v1';
  const LEAD = 15 * 60 * 1000;
  const reminders = readJSON(REM_KEY, {});
  const fired = readJSON(FIRED_KEY, {});
  function readJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  const remindAt = (m) => new Date(new Date(m.kickoff).getTime() - LEAD);
  const titleOf = (m) => (m.home.ar || m.home.name) + ' × ' + (m.away.ar || m.away.name);
  const bodyOf = (m) => 'بعد 15 دقيقة · ' + (m.channel ? m.channel : 'الماتش على وشك يبدأ');
  const native = () => (window.MatchesNative && window.MatchesNative.available && window.MatchesNative.available()) ? window.MatchesNative : null;

  function askPermission() {
    const n = native();
    if (n && n.requestNotificationPermission) { try { n.requestNotificationPermission(); return; } catch (e) {} }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try { Notification.requestPermission(); } catch (e) {}
    }
  }

  function scheduleNative(m) {
    const n = native(); if (!n || !n.schedule) return;
    try { n.schedule(m.id, titleOf(m), bodyOf(m), remindAt(m).getTime()); } catch (e) {}
  }
  function cancelNative(id) {
    const n = native(); if (!n || !n.cancel) return;
    try { n.cancel(id); } catch (e) {}
  }
  function syncReminders() {
    if (!state.data) return;
    for (const id of Object.keys(reminders)) {
      const m = state.data.matches.find((x) => x.id === id);
      if (m && !fired[id]) scheduleNative(m);
    }
  }

  async function fire(m) {
    const opts = { body: bodyOf(m), tag: m.id, icon: './icons/icon-192.png', dir: 'rtl', lang: 'ar' };
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && reg.showNotification) { await reg.showNotification(titleOf(m), opts); return true; }
      }
    } catch (e) {}
    try { new Notification(titleOf(m), opts); return true; } catch (e) { return false; }
  }

  // جوّا تطبيق أندرويد الإشعار جاي من الألارم نفسه، فمش بنبعت واحد تاني من الصفحة
  async function runReminder(m, id) {
    if (native()) { fired[id] = 1; saveJSON(FIRED_KEY, fired); return; }
    const ok = await fire(m);
    const denied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
    if (ok || denied) { fired[id] = 1; saveJSON(FIRED_KEY, fired); }
  }

  function checkReminders() {
    if (!state.data) return;
    const now = Date.now();
    let changed = false;
    for (const id of Object.keys(reminders)) {
      const ko = new Date(reminders[id]).getTime();
      const at = ko - LEAD;
      if (!fired[id] && now >= at && now <= ko + 5 * 60 * 1000) {
        const m = state.data.matches.find((x) => x.id === id);
        if (m) { runReminder(m, id); changed = true; }
      }
      if (now > ko + 3 * 60 * 60 * 1000) { delete reminders[id]; delete fired[id]; saveJSON(FIRED_KEY, fired); changed = true; }
    }
    if (changed) { saveJSON(REM_KEY, reminders); render(); }
  }

  function toggleReminder(id) {
    const m = state.data && state.data.matches.find((x) => x.id === id);
    if (!m) return;
    if (reminders[id]) { delete reminders[id]; cancelNative(id); }
    else { reminders[id] = m.kickoff; askPermission(); scheduleNative(m); }
    saveJSON(REM_KEY, reminders);
    render();
  }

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
        // علامة «بث مجاني» على الدوري المصري بس لما يكون فيه صفحة بث فعلية
        const free = FREE[m.league] && (m.league !== 'الدوري المصري' || m.watch) ? FREE[m.league] : null;
        const w = watchFor(m);
        const canRemind = m.state === 'pre' && remindAt(m).getTime() > Date.now();
        const on = !!reminders[m.id];
        const acts = (w || canRemind) ? '<div class="acts">' +
          (w ? '<a class="watch" href="' + esc(w.url) + '" target="_blank" rel="noopener"' + (w.pkg ? ' data-pkg="' + esc(w.pkg) + '"' : '') + '>' + ICON_PLAY + 'شاهد<span class="ch">' + esc(w.label) + '</span></a>' : '') +
          (canRemind ? '<button class="bellbtn' + (on ? ' on' : '') + '" type="button" data-remind="' + esc(m.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + (on ? ICON_CHECK + 'هيذكّرك ' + hhmm(remindAt(m)) : ICON_BELL + 'ذكّرني') + '</button>' : '') +
          '</div>' : '';
        out.push('<article class="match' + (st.cls === 'live' ? ' live' : '') + '" data-id="' + esc(m.id) + '">' +
          '<div class="m-top"><span class="comp">' + esc(m.league) + (m.channel ? '<span class="chan">' + esc(m.channel) + '</span>' : '') + (free ? '<span class="free">' + ICON_TV + 'بث مجاني</span>' : '') + '</span>' +
          '<span class="when ' + st.cls + '">' + (st.cls === 'live' ? '<i class="pulse"></i>' : '') + esc(st.text) + '</span></div>' +
          '<div class="team' + hCls + '"><span class="badge" style="background:hsl(' + hue(m.home.name) + ' 42% 38%)">' + esc(initials(m.home)) + '</span><span class="name">' + esc(m.home.ar || m.home.name) + '</span><span class="sc">' + (hasScore ? hs : '') + '</span></div>' +
          '<div class="team' + aCls + '"><span class="badge" style="background:hsl(' + hue(m.away.name) + ' 42% 38%)">' + esc(initials(m.away)) + '</span><span class="name">' + esc(m.away.ar || m.away.name) + '</span><span class="sc">' + (hasScore ? as : '') + '</span></div>' +
          delayNote + acts + '</article>');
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
      syncReminders();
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

  // زر شاهد: جوّا تطبيق أندرويد بيفتح تطبيق الناقل لو متسطّب، وإلا بيفتح اللينك الرسمي
  list.addEventListener('click', (e) => {
    const a = e.target.closest ? e.target.closest('a.watch') : null;
    if (a) {
      const n = native();
      if (n && n.openStream) {
        // كل لينكات المشاهدة بتفتح جوّه التطبيق، مفيش خروج للمتصفح
        e.preventDefault();
        try { n.openStream(a.href); } catch (err) {}
        return;
      }
      if (n && n.openUrl) {
        e.preventDefault();
        try { n.openUrl(a.href, a.getAttribute('data-pkg') || ''); } catch (err) {}
      }
      return;
    }
    const b = e.target.closest ? e.target.closest('[data-remind]') : null;
    if (b) { e.preventDefault(); toggleReminder(b.getAttribute('data-remind')); }
  });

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
  checkReminders();
  setInterval(checkReminders, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
  setInterval(() => load(false), 5 * 60 * 1000);
  setInterval(liveTick, 60 * 1000);
  setInterval(() => { if (state.data) render(); }, 60 * 1000);

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js?v=' + V).catch(() => {});
})();
