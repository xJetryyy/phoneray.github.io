/* PhoneRay — Telegram-приложение (новый стиль). Без сборки: обычный JS.
 * Вкладки: Главная, Рулетка (тел/пк), Топ, Профиль. Новая вкладка = объект в TABS + функция build(root).
 * Тестовый режим (без регистрации и бота): PHONERAY_DEMO=true в config.js, либо ?demo в адресе,
 * либо автоматически, если приложение открыто не из Telegram. */
(function () {
  'use strict';
  const tg = window.Telegram && window.Telegram.WebApp;
  const DEMO = window.PHONERAY_DEMO === true || /[?&]demo/.test(location.search) || !(tg && tg.initData);
  const API = String(window.PHONERAY_API || '').replace(/\/+$/, '');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  const p2 = (n) => String(n).padStart(2, '0');
  const fmtT = (s) => { s = Math.max(0, Math.ceil(s)); return p2(s / 3600 | 0) + ':' + p2(s % 3600 / 60 | 0) + ':' + p2(s % 60); };
  const nick = (s) => { const a = Array.from(String(s == null ? '' : s)); return a.length > 9 ? a.slice(0, 9).join('') + '...' : a.join(''); };   // ник: максимум 9 символов
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* нет доступа — не страшно */ } },
  };
  /* настройки игрока (хранятся на устройстве): anim — on | reduced | off */
  const CFG = Object.assign({ anim: 'on', haptic: true, video: true, blur: true, live: true, tutorial: true, done: false }, store.get('pr_cfg') || {});
  let REDUCED = CFG.anim !== 'on';   // «уменьшить» и «выкл»: тяжёлые анимации (canvas, видео, бегущие числа) не работают
  const haptic = (k) => { if (!CFG.haptic) return; try { const h = tg && tg.HapticFeedback; if (h) (k === 'success' || k === 'error') ? h.notificationOccurred(k) : h.impactOccurred(k || 'light'); } catch (e) { /* ignore */ } };

  /* редкости: по возрастанию */
  const RAR = [['Мусор', '#7d8597'], ['Необычный', '#4ade80'], ['Редкий', '#3b82f6'], ['Эпический', '#a855f7'], ['Легендарный', '#f59e0b'], ['Мифический', '#ef4444'],
    ['Хроматический', '#22d3ee'], ['Коллекционный', '#eab308'], ['Секретный', '#ec4899'], ['Космический', '#6366f1'], ['Экзотический', '#14b8a6'], ['Уникальный', '#fde047']];
  const rc = (r) => (RAR.find((x) => x[0] === r) || [0, '#8b95ad'])[1];
  const rank = (r) => RAR.findIndex((x) => x[0] === r);

  /* подпись карточки от бота: разрешены только простые теги */
  const OK = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', CODE: 'code' };
  function safeHtml(html) {
    const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    const frag = document.createDocumentFragment();
    (function walk(src, dst) {
      src.childNodes.forEach((n) => {
        if (n.nodeType === 3) dst.appendChild(document.createTextNode(n.nodeValue));
        else if (n.nodeType === 1) { const t = OK[n.tagName]; if (t) { const e = document.createElement(t); walk(n, e); dst.appendChild(e); } else walk(n, dst); }
      });
    })(doc.body.firstChild, frag);
    return frag;
  }

  function tgInit() {
    const setH = () => document.documentElement.style.setProperty('--app-h', ((tg && tg.viewportStableHeight) || window.innerHeight) + 'px');
    setH(); window.addEventListener('resize', setH);
    if (!tg) return;
    try { tg.ready(); tg.expand(); tg.setHeaderColor('#050505'); tg.setBackgroundColor('#050505'); tg.onEvent('viewportChanged', setH); tg.onEvent('fullscreenChanged', setH); } catch (e) { /* старые клиенты */ }
    // ПК и ноутбук (платформа не android/ios): сразу открываем на весь экран; если клиент потребует жест — повторим при первом касании
    const full = () => { try { if (!/android|ios/i.test(tg.platform || '') && !tg.isFullscreen && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0') && tg.requestFullscreen) tg.requestFullscreen(); } catch (e) { /* не поддерживается */ } };
    full(); document.addEventListener('pointerdown', full, { once: true });
  }
  function toast(msg, kind) {
    const t = document.createElement('div'); t.className = 'toast' + (kind ? ' ' + kind : ''); t.textContent = msg;
    $('#toasts').appendChild(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 3000);
  }

  /* ---------- данные: боевой API или демо ---------- */
  const DEMO_REG = Date.now() - 128 * 864e5;   // в демо «зарегистрирован 128 дней назад»
  const DEMO_CD = 8;   // в демо перезарядка 8 секунд, чтобы удобно тестировать
  const demo = Object.assign({ balance: 25000, points: 3, tel: 0, pc: 0, perks: {} }, store.get('pr_demo') || {});
  const DEMO_POOL = {
    tel: [['Nokia 3310', 'Мусор'], ['Xiaomi Redmi 6A', 'Необычный'], ['Samsung Galaxy A52', 'Редкий'], ['iPhone 11', 'Эпический'], ['iPhone 15 Pro', 'Легендарный'], ['Galaxy Z Fold 5', 'Мифический'], ['Vertu Signature', 'Экзотический']],
    pc: [['HDD Hitachi 7K1000', 'Мусор'], ['Intel Core i5-9400', 'Необычный'], ['AMD Ryzen 5 3600', 'Редкий'], ['Intel Core i7-14700K', 'Эпический'], ['AMD Ryzen 9 9950X', 'Легендарный'], ['Corsair AX1600i', 'Мифический'], ['NVIDIA RTX PRO 6000 Blackwell', 'Экзотический']],
  };
  const price = (r) => [800, 3000, 9000, 30000, 50000, 80000, 90000, 110000, 150000, 300000, 2100000, 5000000][rank(r)] || 1000;
  const left = (t) => Math.max(0, Math.ceil((t - Date.now()) / 1000));
  async function demoApi(path, opts) {
    await sleep(120);
    const kind = (path.match(/\/(tel|pc)$/) || [])[1];
    if (path === '/api/me') return { ok: true, registered_at: DEMO_REG, user: { id: 1, name: 'Демо-игрок' }, balance: demo.balance, points: demo.points,
      tel: { remaining: left(demo.tel), free: 0 }, pc: { remaining: left(demo.pc), free: 0 } };
    if (path.startsWith('/api/pool/')) return { ok: true, items: DEMO_POOL[kind].map((x, i) => ({ id: i, name: x[0], rarity: x[1] })) };
    if (path.startsWith('/api/spin/')) {
      if (demo[kind] > Date.now()) return { ok: false, error: 'cooldown', remaining: left(demo[kind]) };
      const w = [40, 28, 14, 8, 5, 3, 2], pick = (() => { let r = Math.random() * 100, i = 0; while (i < 6 && r > w[i]) { r -= w[i]; i++; } return DEMO_POOL[kind][i]; })();
      demo[kind] = Date.now() + DEMO_CD * 1000; demo.balance += 0; store.set('pr_demo', demo);
      const cap = (kind === 'tel' ? '📱 Модель: <b>' : '🖥 Деталь: <b>') + pick[0] + '</b>\n🏷 Редкость: ' + pick[1] + '\n💰 Цена: ' + fmt(price(pick[1])) + '₽\n\n(тестовый режим: ничего не сохраняется)';
      return { ok: true, cards: [{ kind, name: pick[0], rarity: pick[1], photo: null, caption: cap }], tel: { remaining: left(demo.tel), free: 0 }, pc: { remaining: left(demo.pc), free: 0 } };
    }
    if (path === '/api/stats') {
      dl.online = Math.max(2, Math.min(24, dl.online + (Math.random() * 5 | 0) - 2)); if (Math.random() < .35) dl.players += 1 + (Math.random() * 2 | 0);
      return { ok: true, players: dl.players, online: dl.online, team: 7, ping: 38 + (Math.random() * 70 | 0) };
    }
    if (path === '/api/top') return { ok: false };
    if (path === '/api/perks') return pkPayload();
    if (path === '/api/perks/upgrade') return pkDemoUpgrade(opts && opts.body && opts.body.key);
    return { ok: false, error: 'demo' };
  }
  async function api(path, opts) {
    opts = opts || {};
    if (DEMO) return demoApi(path, opts);
    const headers = { 'Content-Type': 'application/json' };
    if (tg && tg.initData) headers.Authorization = 'tma ' + tg.initData;
    let res, data = null;
    try { res = await fetch(API + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined }); } catch (e) { return { ok: false, error: 'network' }; }
    try { data = await res.json(); } catch (e) { /* не JSON */ }
    if (!data) data = { ok: false, error: 'http_' + res.status };
    if (['auth', 'banned', 'terms'].includes(data.error)) { $('#gateText').textContent = data.message || 'Закройте приложение и откройте его снова через бота.'; $('#gate').hidden = false; }
    return data;
  }

  /* ---------- общее состояние ---------- */
  const S = { me: null, cd: { tel: 0, pc: 0 }, kind: 'tel', spins: (store.get('pr_stats') || {}).spins || 0, best: (store.get('pr_stats') || {}).best || null, cards: (store.get('pr_stats') || {}).cards || 0, streak: (store.get('pr_stats') || {}).streak || 0, tab: null, tabs: {}, tot: {} };
  const setCd = (kind, o) => { if (o) S.cd[kind] = Date.now() + Math.max(0, o.remaining) * 1000; };
  async function refreshMe() {
    const d = await api('/api/me'); if (!d || !d.ok) return;
    S.me = d; setCd('tel', d.tel); setCd('pc', d.pc);
    $('#balChip').textContent = '₽ ' + fmt(d.balance); $('#ptsChip').textContent = '🌐 ' + fmt(d.points);
    tick();
  }
  const status = (kind) => { const l = (S.cd[kind] - Date.now()) / 1000; return l > 0 ? fmtT(l) : 'Готово'; };
  const tick = () => Object.values(S.tabs).forEach((t) => t.onTick && t.onTick());
  setInterval(tick, 1000);

  /* живой фон баннера: серые точки с линиями связи, радар-развёртка и расходящиеся кольца (в одном времени) */
  function heroFx(hero) {
    const cv = document.createElement('canvas'); cv.className = 'hero-fx'; hero.prepend(cv);
    const ctx = cv.getContext('2d'); let W = 0, H = 0, P = [], last = 0;
    const OMEGA = Math.PI * 2 / 4;   // оборот радара за 4 секунды
    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1); W = hero.clientWidth; H = hero.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      P = Array.from({ length: Math.round(W * H / 4600) }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * 80, vy: (Math.random() - .5) * 80, r: Math.random() * 1.3 + .7 }));
    }
    size(); window.addEventListener('resize', size);
    function frame(t) {
      requestAnimationFrame(frame);
      if (!W || W !== hero.clientWidth || H !== hero.clientHeight) size();
      const pg = hero.closest('.page'); if (document.hidden || REDUCED || !W || (pg && !pg.classList.contains('on'))) { last = t; return; }
      const dt = Math.min(.05, (t - last) / 1000); last = t; const sec = t / 1000;
      const cx = W * .78, cy = H * .45, lead = sec * OMEGA;          // lead — угол ведущей кромки радара (по часовой от «12 часов»)
      hero.style.setProperty('--ang', (lead * 180 / Math.PI % 360).toFixed(1) + 'deg');
      ctx.clearRect(0, 0, W, H);
      const R = Math.hypot(W, H) * .6, prog = (sec % 2.4) / 2.4;     // кольцо расходится из центра радара
      ctx.strokeStyle = 'rgba(255,255,255,' + ((1 - prog) * .22).toFixed(3) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, prog * R, 0, 7); ctx.stroke();
      const prog2 = ((sec + 1.2) % 2.4) / 2.4; ctx.strokeStyle = 'rgba(255,255,255,' + ((1 - prog2) * .12).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(cx, cy, prog2 * R, 0, 7); ctx.stroke();
      P.forEach((p) => {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
        let d = (lead - Math.PI / 2) - Math.atan2(p.y - cy, p.x - cx); d = ((d % 6.2832) + 6.2832) % 6.2832;
        p.b = d < 1.3 ? 1 - d / 1.3 : 0;                               // подсветка точки, мимо которой прошёл радар
      });
      for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) {
        const a = P[i], b = P[k], dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 92) { ctx.strokeStyle = 'rgba(255,255,255,' + ((1 - dist / 92) * (.2 + .5 * Math.max(a.b, b.b))).toFixed(3) + ')'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      P.forEach((p) => { ctx.fillStyle = 'rgba(255,255,255,' + (.3 + .7 * p.b).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + p.b * 1.6, 0, 7); ctx.fill(); });
    }
    requestAnimationFrame(frame);
  }

  /* ---------- карточка «Данные в реальном времени» на главной: опрос /api/stats раз в 5 секунд, пока открыта главная ---------- */
  const dl = { players: 1284, online: 9 };   // только для тестового режима
  function liveHTML() {
    const c = (k, l, u) => '<div class="lc"><b><i data-n="' + k + '">–</i>' + (u ? '<small>' + u + '</small>' : '') + '</b><span>' + l + '</span></div>';
    return '<div class="live"><canvas class="live-fx"></canvas><div class="live-h"><i class="ld"></i>Данные в реальном времени</div><div class="lgrid">' +
      c('players', 'Игроков в боте') + c('online', 'Сейчас играют') + c('team', 'Игроков в команде') + c('ping', 'Пинг бота', 'мс') + '</div></div>';
  }
  function liveInit(root) {
    let timer = 0, busy = false;
    const num = (el, to) => {   // число плавно «докручивается» до нового значения
      const from = el._v == null ? 0 : el._v, t0 = performance.now(); el._v = to; cancelAnimationFrame(el._r);
      if (REDUCED || from === to) { el.textContent = fmt(to); return; }
      const st = (t) => { const q = Math.min(1, (t - t0) / 600); el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - q, 3)))); if (q < 1) el._r = requestAnimationFrame(st); };
      el._r = requestAnimationFrame(st);
    };
    async function poll() {
      if (busy || document.hidden || !CFG.live) return; busy = true;
      const t0 = performance.now(), d = await api('/api/stats'), rtt = Math.round(performance.now() - t0); busy = false;
      if (!d || !d.ok) return;
      const v = { players: d.players, online: d.online, team: d.team, ping: d.ping != null ? d.ping : rtt };   // пинг: от бота, а если не прислал — время ответа запроса
      Object.keys(v).forEach((k) => { const e = $('[data-n="' + k + '"]', root); if (e && v[k] != null) num(e, Math.round(+v[k]) || 0); });
    }
    return { start() { poll(); clearInterval(timer); timer = setInterval(poll, 5000); }, stop() { clearInterval(timer); } };
  }
  function liveFx(card) {   // лёгкий фон: медленно плывущие мягкие блики и поднимающиеся точки
    const cv = $('.live-fx', card), ctx = cv.getContext('2d'); let W = 0, H = 0, P = [], last = 0;
    function size() {
      const d = Math.min(2, window.devicePixelRatio || 1); W = card.clientWidth; H = card.clientHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      P = Array.from({ length: Math.round(W / 22) }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 6 + Math.random() * 14, r: .6 + Math.random() * 1.3, ph: Math.random() * 6 }));
    }
    size(); window.addEventListener('resize', size);
    function frame(t) {
      requestAnimationFrame(frame);
      const pg = card.closest('.page'), dt = Math.min(.05, (t - last) / 1000); last = t;
      if (document.hidden || REDUCED || (pg && !pg.classList.contains('on'))) return;
      if (!W || W !== card.clientWidth || H !== card.clientHeight) size();
      const s = t / 1000; ctx.clearRect(0, 0, W, H);
      [[.2, .3, 0], [.8, .7, 2.1], [.5, .5, 4.2]].forEach((b) => {
        const x = W * (b[0] + Math.sin(s * .35 + b[2]) * .18), y = H * (b[1] + Math.cos(s * .28 + b[2]) * .25), g = ctx.createRadialGradient(x, y, 0, x, y, W * .45);
        g.addColorStop(0, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
      P.forEach((p) => {
        p.y -= p.v * dt; p.x += Math.sin(s + p.ph) * 4 * dt; if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
        ctx.fillStyle = 'rgba(255,255,255,' + (.15 + .35 * Math.pow(Math.sin(s * 1.5 + p.ph), 2)).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      });
    }
    requestAnimationFrame(frame);
  }

  /* ---------- вкладка: Главная ---------- */
  function buildHome(root) {
    root.innerHTML =
      '<div class="hero"><div class="hero-in"><div class="sub" style="margin:0 0 8px">Сезон 1</div><h1>PhoneRay</h1>' +
      '<p class="sub">Собирай телефоны и детали для ПК, продавай и расти в топе.</p><button class="btn" data-kind="tel">Крутить</button></div></div>' +
      liveHTML() + '<h2>Рулетка</h2><p class="sub">Следующая карточка — по таймеру</p>' +
      '<div class="grid2">' + ['tel', 'pc'].map((k) => '<button class="tile" data-kind="' + k + '"><div class="pv">' + (k === 'tel' ? 'ТЕЛ' : 'ПК') + '</div><div class="tb"><div class="tn">' +
        (k === 'tel' ? 'Телефон' : 'Деталь для ПК') + '</div><div class="tm"><span>Перезарядка</span><b data-st="' + k + '">…</b></div></div></button>').join('') + '</div>' +
      '<h2>Как играть</h2><div class="card"><ol><li><b>Крутите «Тел» и «Пк».</b> Раз в несколько часов выпадает карточка.</li>' +
      '<li><b>Смотрите на редкость.</b> От Мусора до Уникального — чем выше, тем дороже.</li><li><b>Зарабатывайте.</b> Продавайте карточки, улучшайте и собирайте ПК в боте.</li></ol></div>';
    heroFx($('.hero', root)); liveFx($('.live', root)); const lv = liveInit(root);
    $$('[data-kind]', root).forEach((b) => b.addEventListener('click', () => { S.kind = b.dataset.kind; go('roll'); }));
    return { onShow: lv.start, onHide: lv.stop, onTick() { $$('[data-st]', root).forEach((e) => { e.textContent = status(e.dataset.st); }); } };
  }

  /* ---------- вкладка: Рулетка ---------- */
  function buildRoll(root) {
    const CLK = (() => {   // часы для кнопки в перезарядке: кольцо-прогресс, деления и две вращающиеся стрелки
      let t = '';
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r1 = i % 3 ? 37 : 34; t += '<line class="tk" x1="' + (50 + Math.sin(a) * r1).toFixed(1) + '" y1="' + (50 - Math.cos(a) * r1).toFixed(1) + '" x2="' + (50 + Math.sin(a) * 41).toFixed(1) + '" y2="' + (50 - Math.cos(a) * 41).toFixed(1) + '"/>'; }
      const sp = (d) => '<animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="' + d + 's" repeatCount="indefinite"/>';
      return '<svg class="clk" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="46"/><circle class="prg" cx="50" cy="50" r="46" transform="rotate(-90 50 50)" stroke-dasharray="289.03" stroke-dashoffset="0"/>' + t +
        '<line class="hd2" x1="50" y1="50" x2="50" y2="30">' + sp(48) + '</line><line class="hd" x1="50" y1="50" x2="50" y2="14">' + sp(4) + '</line><circle cx="50" cy="50" r="3" fill="#fff"/></svg>';
    })();
    root.innerHTML = '<h2 style="margin-top:0">Рулетка</h2><p class="sub">Карточка сразу попадает в инвентарь бота.</p>' +
      '<div class="seg"><button data-k="tel">Тел</button><button data-k="pc">Пк</button></div>' +
      '<div class="slot"><div><div class="s-name">Готовы?</div><div class="s-hint">Нажмите «Крутить»</div></div></div>' +
      '<div class="spinwrap"><canvas class="spin-fx"></canvas><button class="btn spin"><span class="lbl">Крутить</span>' + CLK + '</button></div><div class="timer"></div><div class="out"></div>';
    const slot = $('.slot', root), name = $('.s-name', root), hint = $('.s-hint', root), btn = $('.spin', root), lbl = $('.lbl', root), prg = $('.prg', root), timer = $('.timer', root), out = $('.out', root);
    const pools = {}; let busy = false;
    const loadPool = async (k) => { if (pools[k]) return; const d = await api('/api/pool/' + k); pools[k] = (d && d.ok && d.items) || []; };
    function paint() {
      $$('.seg button', root).forEach((b) => b.classList.toggle('on', b.dataset.k === S.kind));
      if (busy) return;
      const l = (S.cd[S.kind] - Date.now()) / 1000;
      const cd = l > 0, k = S.kind;
      btn.disabled = cd; btn.classList.toggle('cd', cd); lbl.textContent = cd ? 'Ждём ' + fmtT(l) : 'Крутить';
      if (cd) { S.tot[k] = Math.max(S.tot[k] || 0, l); prg.style.strokeDashoffset = (289.03 * (1 - l / S.tot[k])).toFixed(1); } else S.tot[k] = 0;
      timer.innerHTML = l > 0 ? 'Следующий прокрут через <b>' + fmtT(l) + '</b>' : '';
    }
    $$('.seg button', root).forEach((b) => b.addEventListener('click', () => { if (busy) return; S.kind = b.dataset.k; out.innerHTML = ''; loadPool(S.kind); paint(); }));
    btn.addEventListener('click', async () => {
      if (busy) return; busy = true; const kind = S.kind; haptic('medium'); out.innerHTML = '';
      btn.disabled = true; btn.classList.remove('cd'); lbl.textContent = '…'; timer.innerHTML = ''; burst(36); slot.classList.add('run'); hint.textContent = 'Выбираем карточку';
      let failed = false;
      const req = api('/api/spin/' + kind, { method: 'POST' }).then((r) => { if (!r || !r.ok) failed = true; return r; });
      await loadPool(kind);
      const t0 = Date.now(), pool = pools[kind];
      while (Date.now() - t0 < 2400 && !failed) {
        const it = pool.length ? pool[Math.random() * pool.length | 0] : { name: '…', rarity: 'Мусор' };
        slot.style.setProperty('--rc', rc(it.rarity)); name.textContent = it.name || '…'; haptic('light');
        await sleep(90 + (Date.now() - t0) / 10);
      }
      const res = await Promise.race([req, sleep(15000).then(() => null)]);
      slot.classList.remove('run'); busy = false;
      if (!res || !res.ok) {
        haptic('error'); name.textContent = 'Не вышло'; hint.textContent = 'Попробуйте ещё раз';
        toast(res && res.error === 'cooldown' ? 'Перезарядка ещё не прошла' : (res && res.message) || 'Не получилось. Попробуйте ещё раз.', 'bad');
        if (res && res.remaining) S.cd[kind] = Date.now() + res.remaining * 1000;
        paint(); return;
      }
      haptic('success'); burst(50);
      const c = res.cards[0]; slot.style.setProperty('--rc', rc(c.rarity)); name.textContent = c.name || '—'; hint.textContent = c.rarity;
      out.innerHTML = '';
      res.cards.forEach((x) => {
        const card = document.createElement('div'); card.className = 'res'; card.style.setProperty('--rc', rc(x.rarity));
        card.innerHTML = '<div class="rar"><span class="dot"></span>' + esc(x.rarity) + (x.mutation ? ' · 🧬 ' + esc(x.mutation) : '') + '</div>' + (x.photo ? '<img alt="" src="' + esc(API + x.photo) + '">' : '');
        const cap = document.createElement('div'); cap.className = 'cap'; cap.appendChild(safeHtml(x.caption)); card.appendChild(cap); out.appendChild(card);
        if (S.best === null || rank(x.rarity) > rank(S.best)) S.best = x.rarity;
      });
      res.cards.forEach((x) => { S.streak = rank(x.rarity) >= 5 ? S.streak + 1 : 0; });   // серия подряд: Мифический и выше (индекс 5+)
      S.spins += res.cards.length; S.cards += res.cards.length; store.set('pr_stats', { spins: S.spins, best: S.best, cards: S.cards, streak: S.streak });
      (res.notices || []).forEach((n, i) => setTimeout(() => toast(n), 500 + i * 700));
      setCd('tel', res.tel); setCd('pc', res.pc); paint(); refreshMe();
    });
    /* частицы вокруг кнопки (одинаковые для «Тел» и «Пк»): светящиеся искры; при прокрутке и результате — взрыв искр с кольцом-волной */
    const pc = $('.spin-fx', root), pg = pc.getContext('2d'), PX = 16, PY = 18; let PW = 0, PH = 0, PP = [], RG = [], acc = 0, lastT = 0;
    function psize() { const d = Math.min(2, window.devicePixelRatio || 1); PW = pc.clientWidth; PH = pc.clientHeight; pc.width = PW * d; pc.height = PH * d; pg.setTransform(d, 0, 0, d, 0, 0); }
    function emit(burst) {
      if (!PW) return;
      const x0 = PX, x1 = PW - PX, y0 = PY, y1 = PH - PY, r = Math.random(), ang = Math.random() * Math.PI * 2; let x, y, nx = 0, ny = 0;
      if (burst) { x = (x0 + x1) / 2 + (Math.random() - .5) * (x1 - x0) * .7; y = (y0 + y1) / 2; nx = Math.cos(ang); ny = Math.sin(ang); }
      else if (r < .45) { x = x0 + Math.random() * (x1 - x0); y = y0; ny = -1; }
      else if (r < .6) { x = x0 + Math.random() * (x1 - x0); y = y1; ny = 1; }
      else if (r < .8) { x = x0; y = y0 + Math.random() * (y1 - y0); nx = -1; }
      else { x = x1; y = y0 + Math.random() * (y1 - y0); nx = 1; }
      const sp = burst ? 70 + Math.random() * 110 : 12 + Math.random() * 26;
      PP.push({ x, y, vx: nx * sp + (Math.random() - .5) * 14, vy: ny * sp - (burst ? 0 : 10) + (Math.random() - .5) * 14, l: 0, life: burst ? .7 + Math.random() * .7 : 1.1 + Math.random() * 1.2, r: .8 + Math.random() * 1.6, s: !!burst, ph: Math.random() * 6 });
    }
    function burst(n) { for (let i = 0; i < n; i++) emit(true); if (PW) RG.push({ l: 0, life: .7 }); }
    function pframe(t) {
      requestAnimationFrame(pframe);
      const dt = Math.min(.05, (t - lastT) / 1000); lastT = t;
      if (document.hidden || REDUCED || !root.classList.contains('on')) return;
      if (!PW || PW !== pc.clientWidth || PH !== pc.clientHeight) psize();
      acc += (busy ? 70 : (S.cd[S.kind] - Date.now() <= 0) ? 22 : 0) * dt; while (acc >= 1) { emit(false); acc--; }
      pg.clearRect(0, 0, PW, PH); PP = PP.filter((p) => (p.l += dt) < p.life); RG = RG.filter((g) => (g.l += dt) < g.life);
      const mx = PW / 2, my = PH / 2;
      RG.forEach((g) => {   // кольцо-волна от кнопки
        const q = g.l / g.life; pg.strokeStyle = 'rgba(255,255,255,' + ((1 - q) * .45).toFixed(2) + ')'; pg.lineWidth = 1.5;
        pg.beginPath(); pg.ellipse(mx, my, (mx - PX) * (.25 + .95 * q), (my - PY) * (.4 + 1.6 * q), 0, 0, 7); pg.stroke();
      });
      pg.shadowColor = 'rgba(255,255,255,.9)'; pg.shadowBlur = 6;
      PP.forEach((p) => {
        p.vx *= 1 - dt * (p.s ? 2.2 : 1.2); p.vy *= 1 - dt * (p.s ? 2.2 : 1.2); p.x += p.vx * dt; p.y += p.vy * dt;
        const a = p.s ? (1 - p.l / p.life) * .95 : Math.sin(Math.PI * p.l / p.life) * (.5 + .45 * Math.sin(t / 90 + p.ph));
        if (p.s) {   // искра-росчерк: короткая линия вдоль движения
          const sp = Math.hypot(p.vx, p.vy) || 1, len = Math.min(16, sp * .1 + 2);
          pg.strokeStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')'; pg.lineWidth = p.r * .8 + .5; pg.lineCap = 'round';
          pg.beginPath(); pg.moveTo(p.x, p.y); pg.lineTo(p.x - p.vx / sp * len, p.y - p.vy / sp * len); pg.stroke();
        } else {     // светящаяся пылинка, крупные — с бликом-крестом
          pg.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')'; pg.beginPath(); pg.arc(p.x, p.y, p.r * 1.1, 0, 7); pg.fill();
          if (p.r > 1.9) { pg.fillRect(p.x - p.r * 2.4, p.y - .4, p.r * 4.8, .8); pg.fillRect(p.x - .4, p.y - p.r * 2.4, .8, p.r * 4.8); }
        }
      });
      pg.shadowBlur = 0;
    }
    requestAnimationFrame(pframe);
    return { onShow() { loadPool(S.kind); paint(); }, onTick: paint };
  }

  /* ---------- вкладка: Топ ---------- */
  function badge(n) {   // щит для мест 1–3: у 1 места по два плоских белых крыла с каждой стороны, у 2 места по одному (все смотрят вверх)
    const sh = 'M14 1 L26 6 V16 C26 23 20 28 14 31 C8 28 2 23 2 16 V6 Z';
    const inner = 'M14 6 L22 9.5 V16 C22 20 19 23 14 25.5 C9 23 6 20 6 16 V9.5 Z';
    // крыло — веер перьев; корни (x=22) спрятаны под щитом, поэтому разрывов у основания нет
    const leaf = (r, t, w, bl) => {
      const dx = t[0] - r[0], dy = t[1] - r[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, mx = r[0] + dx * .55, my = r[1] + dy * .55, f = (v) => +v.toFixed(1);
      return '<path d="M' + f(r[0] + nx * w) + ' ' + f(r[1] + ny * w) + 'Q' + f(mx + nx * bl) + ' ' + f(my + ny * bl) + ' ' + t[0] + ' ' + t[1] +
        'Q' + f(mx - nx * bl) + ' ' + f(my - ny * bl) + ' ' + f(r[0] - nx * w) + ' ' + f(r[1] - ny * w) + 'Z"/>';
    };
    const fan = (list) => list.map((p) => leaf([22, p[0]], [p[1], p[2]], 3.6, 3.8)).join('');
    const wings = n === 1 ? fan([[22.5, 11, 30.5], [20.5, 6, 26.5], [18.5, 2, 21], [16, 1, 15], [13.5, 0, 8.5], [11, 1, 2]])   // 1 место: большие крылья вверх и вниз
      : n === 2 ? fan([[26, 6, 25], [23.5, 2, 21], [21, 1, 16], [18.5, 3, 10.5]]) : '';                                        // 2 место: крылья по центру щита, все смотрят вверх
    const g = wings ? '<g fill="#fff" stroke="#0b0b0b" stroke-width=".7" stroke-linejoin="round">' + wings + '</g>' : '';
    return '<svg class="bdg" viewBox="0 0 52 38" aria-label="Место ' + n + '">' +
      (g ? g + '<g transform="translate(52 0) scale(-1 1)">' + g + '</g>' : '') +
      '<g transform="translate(12 4)"><path d="' + sh + '" fill="#0b0b0b" stroke="currentColor" stroke-width="1.6"/>' +
      '<path d="' + inner + '" fill="none" stroke="currentColor" stroke-width=".8" opacity="' + (n === 1 ? '.75' : '.45') + '"/>' +
      '<text x="14" y="20" text-anchor="middle">' + n + '</text></g></svg>';
  }
  /* ---------- анимированные фоны строк топ-3 (у каждого места своя) ---------- */
  let fxList = [], fxOn = false, fxLast = 0;
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const rise = (o, dt, sec, rgb, glow, amount) => {   // поднимающиеся искры/угольки
    const { ctx, W, H } = o;
    while (o.P.length < W / amount) o.P.push({ x: Math.random() * W, y: H + 4, vy: -(22 + Math.random() * 48), vx: (Math.random() - .5) * 14, l: 0, life: 1.5 + Math.random() * 1.8, r: .6 + Math.random() * 1.5, ph: Math.random() * 6 });
    o.P = o.P.filter((p) => (p.l += dt) < p.life);
    ctx.shadowColor = 'rgba(' + rgb + ',.9)'; ctx.shadowBlur = glow;
    o.P.forEach((p) => {
      p.x += (p.vx + Math.sin(sec * 3 + p.ph) * 8) * dt; p.y += p.vy * dt;
      ctx.fillStyle = 'rgba(' + rgb + ',' + (Math.sin(Math.PI * p.l / p.life) * (.55 + .45 * Math.sin(sec * 9 + p.ph))).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      if (p.r > 1.5) { ctx.fillRect(p.x - p.r * 2.2, p.y - .4, p.r * 4.4, .8); ctx.fillRect(p.x - .4, p.y - p.r * 2.2, .8, p.r * 4.4); }
    });
    ctx.shadowBlur = 0;
  };
  const DRAW_BAL = {
    1(o, sec, dt) {   // 1 место: белые искры вверх + блик, пробегающий по карточке
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H);
      const x = ((sec % 3.2) / 3.2) * (W + 200) - 100, g = ctx.createLinearGradient(x - 45, 0, x + 45, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save(); ctx.transform(1, 0, -.5, 1, H * .25, 0); ctx.fillStyle = g; ctx.fillRect(x - 45, 0, 90, H); ctx.restore();
      rise(o, dt, sec, '255,255,255', 6, 7);
    },
    2(o, sec) {       // 2 место: серебристые волны с бегущими огоньками
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        const amp = 5 + i * 3, f = .013 + i * .004, sp = .9 + i * .4, base = H * (.28 + i * .17);
        const yAt = (x) => base + Math.sin(x * f + sec * sp + i) * amp + Math.sin(x * f * 2.3 - sec * sp * .7) * amp * .4;
        ctx.beginPath(); for (let x = 0; x <= W; x += 4) x ? ctx.lineTo(x, yAt(x)) : ctx.moveTo(x, yAt(x));
        ctx.strokeStyle = 'rgba(215,218,228,' + (.12 + i * .05).toFixed(2) + ')'; ctx.lineWidth = 1.2; ctx.stroke();
        const px = (sec * (45 + i * 20) + i * 80) % (W + 30) - 10, py = yAt(px);
        ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(px, py, 1.7, 0, 7); ctx.fill();
      }
    },
    3(o, sec, dt) {   // 3 место: бегущий по рамке свет, пульсирующее свечение и угольки
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H);
      const gl = ctx.createRadialGradient(W * .12, H * .5, 0, W * .12, H * .5, W * .5);
      gl.addColorStop(0, 'rgba(214,160,100,' + (.16 + .07 * Math.sin(sec * 2.4)).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(214,160,100,0)');
      ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
      rise(o, dt, sec, '240,170,100', 5, 9);
      const r = 12, P = 2 * (W + H) - (8 - 2 * Math.PI) * r, pos = (sec / 3) * P % P;
      rr(ctx, 1, 1, W - 2, H - 2, r); ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.setLineDash([P * .3, P * .7]); ctx.lineDashOffset = -(pos - P * .12); ctx.strokeStyle = 'rgba(214,160,100,.22)'; ctx.stroke();
      ctx.setLineDash([P * .09, P * .91]); ctx.lineDashOffset = -pos; ctx.strokeStyle = 'rgba(255,205,140,.95)'; ctx.shadowColor = 'rgba(240,170,100,.9)'; ctx.shadowBlur = 9; ctx.stroke();
      ctx.shadowBlur = 0; ctx.setLineDash([]);
    },
  };
  function fxLoop(t) {
    requestAnimationFrame(fxLoop);
    const pg = $('#page-top'), dt = Math.min(.05, (t - fxLast) / 1000); fxLast = t;
    if (document.hidden || REDUCED || !pg.classList.contains('on')) return;
    fxList = fxList.filter((o) => o.cv.isConnected);
    fxList.forEach((o) => { if (o.W !== o.row.clientWidth || o.H !== o.row.clientHeight) o.size(); o.fn(o, t / 1000, dt); });
  }
  function rowFx(row, fn) {
    const cv = document.createElement('canvas'); cv.className = 'row-fx'; row.prepend(cv);
    const o = { cv, row, fn, ctx: cv.getContext('2d'), W: 0, H: 0, P: [] };
    o.size = () => { const d = Math.min(2, window.devicePixelRatio || 1); o.W = row.clientWidth; o.H = row.clientHeight; cv.width = o.W * d; cv.height = o.H * d; o.ctx.setTransform(d, 0, 0, d, 0, 0); };
    o.size(); fxList.push(o);
    if (!fxOn) { fxOn = true; requestAnimationFrame(fxLoop); }
  }

  /* новые фоны: «Инвентарь», «Кланы», «Уровни» — по три своих на каждый топ, ни один не повторяется */
  const WH = '255,255,255', SV = '208,212,226', BR = '214,160,100', A = (c, a) => 'rgba(' + c + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
  const DRAW_INV = {
    1(o, sec, dt) {   // плывущие и вращающиеся карточки (параллакс)
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H);
      if (!o.P.length) for (let i = 0; i < 9; i++) o.P.push({ x: Math.random() * W, y: H * (.15 + Math.random() * .7), z: .3 + Math.random() * .7, r: Math.random() * 6, vr: (Math.random() - .5) * 1.2 });
      o.P.forEach((p) => {
        p.x += (8 + p.z * 22) * dt; p.r += p.vr * dt; if (p.x > W + 20) p.x = -20;
        const s = 8 + p.z * 12; ctx.save(); ctx.translate(p.x, p.y + Math.sin(sec + p.r) * 3); ctx.rotate(p.r);
        ctx.strokeStyle = A(WH, .12 + .35 * p.z); ctx.lineWidth = 1; ctx.strokeRect(-s * .35, -s * .5, s * .7, s);
        ctx.beginPath(); ctx.moveTo(-s * .2, -s * .15); ctx.lineTo(s * .2, -s * .15); ctx.moveTo(-s * .2, s * .1); ctx.lineTo(s * .1, s * .1); ctx.stroke(); ctx.restore();
      });
    },
    2(o, sec) {       // соты с бегущей волной подсветки
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H); const r = 11, dx = r * 1.5, dy = r * 1.732;
      for (let c = -1; c * dx < W + r; c++) for (let rw = -1; rw * dy < H + dy; rw++) {
        const x = c * dx, y = rw * dy + (c & 1 ? dy / 2 : 0), w = Math.max(0, Math.sin(x * .028 - sec * 2.2 + Math.sin(y * .05) * 1.5));
        ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, px = x + r * .92 * Math.cos(a), py = y + r * .92 * Math.sin(a); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath();
        if (w > .85) { ctx.fillStyle = A(SV, (w - .85) * 1.6); ctx.fill(); }
        ctx.strokeStyle = A(SV, .05 + .3 * w); ctx.lineWidth = 1; ctx.stroke();
      }
    },
    3(o, sec) {       // вращающиеся пунктирные дуги со спутниками
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H); const cx = W * .62, cy = H * .5; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const r = H * (.2 + i * .19), a = sec * (i % 2 ? -1 : 1) * (.8 + i * .35);
        ctx.strokeStyle = A(BR, .18 + .08 * i); ctx.beginPath(); ctx.arc(cx, cy, r, a, a + 1.5 + i * .3); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, r, a + Math.PI, a + Math.PI + .7); ctx.stroke();
        ctx.fillStyle = A(BR, .9); ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.8, 0, 7); ctx.fill();
      }
      ctx.lineCap = 'butt';
    },
  };
  const DRAW_CLAN = {
    1(o, sec, dt) {   // созвездие: узлы, связи и бегущие по ним импульсы
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H);
      if (!o.P.length) { for (let i = 0; i < Math.round(W / 26); i++) o.P.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * 18, vy: (Math.random() - .5) * 18 }); o.pl = []; o.ac = 0; }
      o.P.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1; });
      const E = []; ctx.lineWidth = 1;
      for (let i = 0; i < o.P.length; i++) for (let k = i + 1; k < o.P.length; k++) {
        const a = o.P[i], b = o.P[k], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 80) { E.push([a, b]); ctx.strokeStyle = A(WH, (1 - d / 80) * .35); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      o.ac += dt * 5; if (!E.length) o.ac = 0; while (o.ac >= 1) { o.ac--; const e = E[Math.random() * E.length | 0]; o.pl.push({ a: e[0], b: e[1], t: 0 }); }
      o.pl = o.pl.filter((q) => (q.t += dt * 1.6) < 1);
      o.pl.forEach((q) => { ctx.fillStyle = A(WH, .95); ctx.beginPath(); ctx.arc(q.a.x + (q.b.x - q.a.x) * q.t, q.a.y + (q.b.y - q.a.y) * q.t, 1.8, 0, 7); ctx.fill(); });
      o.P.forEach((p) => { ctx.fillStyle = A(WH, .55); ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, 7); ctx.fill(); });
    },
    2(o, sec) {       // шеренги шевронов «›››», по которым бежит волна яркости
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H); const sp = 24; ctx.lineWidth = 1.4;
      for (let row = 0; row < 3; row++) {
        const y = H * (.2 + row * .3), off = (sec * (36 + row * 14) + row * 9) % sp, h = 5 + row;
        for (let x = -sp + off; x < W + sp; x += sp) {
          const w = Math.max(0, Math.sin(x * .02 - sec * 2.6 + row)); ctx.strokeStyle = A(SV, .06 + .5 * w);
          ctx.beginPath(); ctx.moveTo(x - h * .6, y - h); ctx.lineTo(x + h * .6, y); ctx.lineTo(x - h * .6, y + h); ctx.stroke();
        }
      }
    },
    3(o, sec) {       // широкие текучие ленты
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < 3; i++) {
        const base = H * (.25 + i * .25), th = 7 + 4 * Math.sin(sec * .8 + i), f = (x, ph) => base + Math.sin(x * .016 + sec * (1.1 + i * .4) + i * 2 + ph) * H * .22 - x * .02;
        ctx.beginPath(); for (let x = 0; x <= W; x += 6) x ? ctx.lineTo(x, f(x, 0)) : ctx.moveTo(x, f(x, 0)); for (let x = W; x >= 0; x -= 6) ctx.lineTo(x, f(x, .5) + th);
        ctx.closePath(); ctx.fillStyle = A(BR, .09 + .03 * i); ctx.fill(); ctx.strokeStyle = A(BR, .28); ctx.lineWidth = 1; ctx.stroke();
      }
    },
  };
  const DRAW_LVL = {
    1(o, sec, dt) {   // эквалайзер с падающими пиками
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H); const n = Math.floor(W / 7); if (o.P.length !== n) o.P = new Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        const hg = H * .85 * (.12 + .88 * Math.abs(Math.sin(sec * (1.1 + i % 5 * .27) + i * .7) * Math.sin(sec * .6 + i * .31))), x = i * 7 + 1;
        o.P[i] = Math.max(hg, o.P[i] - H * .35 * dt);
        ctx.fillStyle = A(WH, .1 + .22 * hg / H); ctx.fillRect(x, H - hg, 4, hg); ctx.fillStyle = A(WH, .7); ctx.fillRect(x, H - o.P[i] - 2, 4, 1.5);
      }
    },
    2(o, sec) {       // расходящиеся волны повышения уровня и мерцающие звёзды
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H); const cx = W * .86, cy = H * .5;
      for (let i = 0; i < 3; i++) { const q = (sec * .45 + i / 3) % 1; ctx.strokeStyle = A(SV, (1 - q) * .4); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, cy, 8 + q * W * .6, 4 + q * H * 1.1, 0, 0, 7); ctx.stroke(); }
      if (!o.P.length) for (let i = 0; i < 7; i++) o.P.push({ x: Math.random() * W, y: Math.random() * H, ph: Math.random() * 6, s: 2 + Math.random() * 2.5 });
      o.P.forEach((p) => { const a = Math.max(0, Math.sin(sec * 2 + p.ph)); if (a > .05) { ctx.strokeStyle = A(SV, a * .8); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x - p.s * a, p.y); ctx.lineTo(p.x + p.s * a, p.y); ctx.moveTo(p.x, p.y - p.s * a); ctx.lineTo(p.x, p.y + p.s * a); ctx.stroke(); } });
    },
    3(o, sec) {       // лестница, по которой поднимается светящаяся точка со шлейфом
      const { ctx, W, H } = o; ctx.clearRect(0, 0, W, H); const n = 8, sw = W / n, sh = (H - 8) / n, pts = [[0, H - 2]];
      for (let i = 0; i < n; i++) pts.push([i * sw, H - 2 - (i + 1) * sh], [(i + 1) * sw, H - 2 - (i + 1) * sh]);
      ctx.strokeStyle = A(BR, .28); ctx.lineWidth = 1.2; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
      const seg = pts.length - 1, u = ((sec * .28) % 1) * seg;
      for (let k = 0; k < 14; k++) {
        const v = Math.max(0, u - k * .06), i = Math.min(seg - 1, v | 0), f = v - i, a = pts[i], b = pts[i + 1];
        ctx.fillStyle = A(BR, (1 - k / 14) * .9); ctx.beginPath(); ctx.arc(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 2.4 * (1 - k / 18), 0, 7); ctx.fill();
      }
    },
  };
  const FXSETS = { bal: DRAW_BAL, inv: DRAW_INV, clan: DRAW_CLAN, lvl: DRAW_LVL };

  const TOPS = [
    { k: 'bal', t: 'Игроки', sub: 'Игроки по балансу', unit: '₽', api: '/api/top', click: true, me: () => S.me && [S.me.user.name, S.me.balance, true],
      fake: [['rampzz', 1194000], ['Minecrafter2014', 1105000], ['julius', 1080000], ['e3x6c7o', 990000], ['missyoumyes17', 854000], ['clearheaded', 812000], ['Radov', 742000], ['Immortal', 701000]] },
    { k: 'inv', t: 'Инвентарь', sub: 'Игроки по числу карточек в инвентаре', unit: 'шт.', api: '/api/top/inventory', me: () => S.me && [S.me.user.name, S.me.inventory != null ? S.me.inventory : S.cards, true],
      fake: [['Radov', 1842], ['rampzz', 1710], ['clearheaded', 1533], ['Immortal', 1294], ['julius', 1120], ['e3x6c7o', 987], ['Minecrafter2014', 860], ['missyoumyes17', 745]] },
    { k: 'clan', t: 'Кланы', sub: 'Кланы по опыту, внесённому за всё время', unit: 'XP', api: '/api/top/clans', nick: false, click: true, clan: true,
      fake: [['MIND', 1248600, { lv: 20, n: 14 }], ['Phone Kings', 1104300, { lv: 18, n: 12 }], ['Nightfall', 962800, { lv: 17, n: 11 }], ['ByteSquad', 741500, { lv: 15, n: 10 }], ['Alpha Wolves', 655200, { lv: 14, n: 9 }], ['Crimson', 498700, { lv: 12, n: 8 }], ['Orbit', 402100, { lv: 11, n: 7 }], ['Zero One', 266400, { lv: 9, n: 5 }]] },
    { k: 'lvl', t: 'Уровни', sub: 'Игроки по уровню', unit: 'ур.', api: '/api/top/levels', me: () => S.me && [S.me.user.name, ownVals().lvl.lvl, true],
      fake: [['Immortal', 87], ['rampzz', 82], ['Radov', 76], ['julius', 71], ['clearheaded', 64], ['Minecrafter2014', 58], ['e3x6c7o', 49], ['missyoumyes17', 41]] },
  ];
  const NAMES = ['julius', 'rampzz', 'Radov', 'Immortal', 'clearheaded', 'e3x6c7o', 'Minecrafter2014', 'missyoumyes17', 'tomorrial', 'yoblox', 'Kaguarakashi', 'ZoD', 'Vitoxal', 'Flexyr', 'nekoMiko', 'ShadowFox', 'Kirito77', 'DarkPhone', 'Lumi', 'Sparrow', 'Vexa', 'Hydra', 'Nova9', 'Pixelo', 'BlackMamba', 'Kenzo', 'Zorro', 'Mirra', 'Atlas', 'Echo'];
  function fakeMembers(clan, n) {   // тестовый состав клана (пока бот не отдаёт настоящий)
    const r = seeded('clan|' + clan), pool = NAMES.slice(), out = [];
    for (let i = 0; i < n; i++) out.push({ name: pool.length ? pool.splice(r() * pool.length | 0, 1)[0] : 'Player' + i, role: i === 0 ? 'leader' : '' });
    return out;
  }
  const CHEV = '<svg class="chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>';
  function buildTop(root) {
    let key = store.get('pr_top'); if (!TOPS.some((t) => t.k === key)) key = 'bal';
    root.innerHTML = '<h2 style="margin-top:0">Топ</h2><div class="seg tops"><i class="pill"></i></div><p class="sub"></p><div class="rows"></div>';
    const seg = $('.tops', root), pill = $('.pill', seg), sub = $('.sub', root), rows = $('.rows', root); let cur = [], tok = 0, prev = -1;
    const idx = () => TOPS.findIndex((t) => t.k === key);
    function movePill() {   // белая «таблетка» плавно переезжает к выбранному топу
      const b = $('button.on', seg); if (!b) return;
      pill.style.width = b.offsetWidth + 'px'; pill.style.transform = 'translateX(' + b.offsetLeft + 'px)';
      if (!pill.classList.contains('a')) requestAnimationFrame(() => pill.classList.add('a'));
      if (seg.scrollTo) seg.scrollTo({ left: b.offsetLeft - (seg.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    }
    TOPS.forEach((t) => { const b = document.createElement('button'); b.dataset.k = t.k; b.textContent = t.t; b.addEventListener('click', () => { if (key === t.k) return; prev = idx(); key = t.k; store.set('pr_top', key); haptic('light'); load(); }); seg.appendChild(b); });
    window.addEventListener('resize', movePill); if (document.fonts && document.fonts.ready) document.fonts.ready.then(movePill);
    async function toggleClan(it, x) {   // раскрыть/свернуть список участников клана (одновременно открыт один)
      const was = it.classList.contains('open'); $$('.it.open', rows).forEach((o) => o.classList.remove('open')); haptic('light'); if (was) return;
      it.classList.add('open'); const g = $('.mgrid', it); if (g.dataset.ok) return; g.dataset.ok = 1;
      let m = x[4] && x[4].members;
      if (!m && !DEMO && x[3] != null) { const d = await api('/api/clan/' + x[3]); if (d && d.ok && d.members) m = d.members; }
      if (!m) m = fakeMembers(x[0], (x[4] && x[4].n) || 8);
      g.innerHTML = m.map((q, j) => { const nm = typeof q === 'string' ? q : q.name, lead = typeof q === 'object' && (q.role === 'leader' || q.leader); return '<div class="row mrow" style="--j:' + j + '"><span class="av">' + esc(String(nm || '?')[0].toUpperCase()) + '</span><span class="nm">' + esc(nick(nm)) + '</span>' + (lead ? '<span class="vl"><small>Глава</small></span>' : '') + '</div>'; }).join('');
      $('.mh', it).textContent = 'Участники · ' + m.length;
    }
    rows.addEventListener('click', (e) => {
      if (!rows.classList.contains('click')) return;
      const r = e.target.closest('.row'); if (!r) return; const it = r.parentNode, i = +it.dataset.i, x = cur[i]; if (!x) return;
      if (TOPS.find((t) => t.k === key).clan) toggleClan(it, x); else if (x[2]) go('profile'); else openPlayer(x, i + 1);
    });
    async function load(first) {
      const my = ++tok, t = TOPS.find((x) => x.k === key), dir = first || prev < 0 ? 1 : (Math.sign(idx() - prev) || 1); prev = -1;
      $$('button', seg).forEach((b) => b.classList.toggle('on', b.dataset.k === key)); movePill();
      rows.style.setProperty('--dx', dir * 24 + 'px');
      const old = !first && !REDUCED && rows.children.length;
      if (old) { rows.style.minHeight = rows.offsetHeight + 'px'; rows.className = 'rows out'; $$('.it', rows).forEach((it, i) => it.style.setProperty('--i', Math.min(i, 8))); }   // старые строки уезжают
      const d = (await Promise.all([api(t.api), old ? sleep(230) : 0]))[0]; if (my !== tok) return;   // пока грузилось, могли переключить вкладку
      const real = !!(d && d.ok && d.items), me = t.me && t.me(),
        list = real ? d.items.map((x) => [x.name, t.clan ? (x.xp != null ? x.xp : x.total_xp != null ? x.total_xp : x.value) : x.value, !!x.me, x.id, t.clan ? { lv: x.level != null ? x.level : x.lv, n: x.members_count != null ? x.members_count : (x.members && x.members.length), members: x.members } : undefined])
          : t.fake.map((x) => [x[0], x[1], false, null, t.clan ? x[2] : undefined]);
      if (me && !list.some((x) => x[2])) list.push(me);   // бот уже пометил вашу строку (me) — второй раз не добавляем
      list.sort((a, b) => b[1] - a[1]); cur = list;
      sub.textContent = t.sub + (real ? '' : '. Пока тестовые данные.'); sub.classList.remove('f'); void sub.offsetWidth; sub.classList.add('f');
      rows.className = 'rows' + (t.click ? ' click' : '') + ' in';
      rows.innerHTML = list.map((x, i) => {
        const e = x[4], sb = t.clan && e ? '<small>' + [e.lv != null ? 'Ур. ' + e.lv : '', e.n != null ? e.n + ' уч.' : ''].filter(Boolean).join(' · ') + '</small>' : '';
        return '<div class="it" data-i="' + i + '" style="--i:' + Math.min(i, 12) + '"><div class="row' + (i < 3 ? ' t' + (i + 1) : '') + (x[2] ? ' me' : '') + '"><span class="rk">' + (i < 3 ? badge(i + 1) : i + 1) + '</span><span class="av"' + (x[2] && AV.url ? ' style="background-image:url(' + AV.url + ')"' : '') + '>' + (x[2] && AV.url ? '' : esc((x[0] || '?')[0].toUpperCase())) + '</span><span class="nm">' +
          esc(t.nick === false ? x[0] : nick(x[0])) + (x[2] ? ' (вы)' : '') + sb + '</span><span class="vl">' + fmt(x[1]) + '<small>' + t.unit + '</small></span>' + (t.clan ? CHEV : '') + '</div>' +
          (t.clan ? '<div class="mem"><div class="mw"><div class="mg"><p class="mh">Загрузка…</p><div class="mgrid"></div></div></div></div>' : '') + '</div>';
      }).join('');
      fxList = [];
      if (!REDUCED) [1, 2, 3].forEach((n) => { const r = $('.row.t' + n, rows); if (r) rowFx(r, FXSETS[t.k][n]); });
      setTimeout(() => { if (my === tok) rows.style.minHeight = ''; }, 700);
    }
    return { onShow: async () => { await refreshMe(); movePill(); load(true); } };
  }

  /* ---------- вкладка: Профиль ---------- */
  /* живой фон карточки профиля: «поле течения» — частицы плывут по меняющемуся потоку вокруг вихря и оставляют светящиеся следы,
     под ними по точечной сетке расходится волна */
  function profileFx(card) {
    const mk = () => { const c = document.createElement('canvas'); c.className = 'pcard-fx'; card.prepend(c); return c; };
    const ct = mk(), cg = mk(), gt = ct.getContext('2d'), gg = cg.getContext('2d');   // следы сверху, сетка снизу
    let W = 0, H = 0, PS = [], last = 0;
    const TAU = Math.PI * 2;
    const spawn = (p) => { p.x = Math.random() * W; p.y = Math.random() * H; p.l = 0; p.life = 2.5 + Math.random() * 4; p.sp = 30 + Math.random() * 40; p.b = Math.random() < .2; p.tr = []; return p; };
    function size() {
      const d = Math.min(1.75, window.devicePixelRatio || 1); W = card.clientWidth; H = card.clientHeight;
      [[ct, gt], [cg, gg]].forEach((x) => { x[0].width = W * d; x[0].height = H * d; x[1].setTransform(d, 0, 0, d, 0, 0); });
      PS = Array.from({ length: Math.round(W * H / 1500) }, () => spawn({}));
    }
    size(); window.addEventListener('resize', size);
    function frame(t) {
      requestAnimationFrame(frame);
      const sec = t / 1000, dt = Math.min(.05, (t - last) / 1000); last = t;
      const pg = card.closest('.page');
      if (document.hidden || REDUCED || (pg && !pg.classList.contains('on'))) return;
      if (!W || W !== card.clientWidth || H !== card.clientHeight) size();
      const cx = W * .74, cy = H * .46, maxD = Math.hypot(W, H) * .7;
      gg.clearRect(0, 0, W, H);                                      // сетка: волна бежит от вихря
      for (let x = 9; x < W; x += 18) for (let y = 9; y < H; y += 18) {
        const d = Math.hypot(x - cx, y - cy), w = Math.max(0, Math.sin(d * .045 - sec * 2.4)), al = (.05 + .3 * w) * Math.max(0, 1 - d / maxD);
        if (al < .02) continue;
        gg.fillStyle = 'rgba(255,255,255,' + al.toFixed(2) + ')'; gg.beginPath(); gg.arc(x, y, .5 + w * 1.1, 0, 7); gg.fill();
      }
      gt.clearRect(0, 0, W, H);                                      // следы частиц
      PS.forEach((p) => {
        const a = Math.sin(p.x * .011 + sec * .3) + Math.cos(p.y * .013 - sec * .23) + Math.sin((p.x + p.y) * .007 + sec * .17);
        let vx = Math.cos(a * 1.6) * p.sp, vy = Math.sin(a * 1.6) * p.sp;
        const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy) + 30, vk = 75 * Math.exp(-d / 150) * (.7 + .3 * Math.sin(sec * .8));
        vx += -dy / d * vk; vy += dx / d * vk;                       // вихрь вокруг центра
        p.x += vx * dt; p.y += vy * dt; p.l += dt;
        const lt = p.tr[p.tr.length - 1];
        if (!lt || Math.hypot(p.x - lt[0], p.y - lt[1]) > 3) { p.tr.push([p.x, p.y]); if (p.tr.length > 18) p.tr.shift(); }
        if (p.l > p.life || p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10) { spawn(p); return; }
        const f = Math.sin(Math.PI * p.l / p.life), n = p.tr.length; gt.lineWidth = p.b ? 1.4 : .9;
        for (let i = 1; i < n; i++) {
          gt.strokeStyle = 'rgba(255,255,255,' + ((i / n) * (p.b ? .8 : .45) * f).toFixed(3) + ')';
          gt.beginPath(); gt.moveTo(p.tr[i - 1][0], p.tr[i - 1][1]); gt.lineTo(p.tr[i][0], p.tr[i][1]); gt.stroke();
        }
        if (p.b) { gt.fillStyle = 'rgba(255,255,255,' + (.9 * f).toFixed(2) + ')'; gt.beginPath(); gt.arc(p.x, p.y, 1.7, 0, TAU); gt.fill(); }
      });
    }
    requestAnimationFrame(frame);
  }

  /* ---------- общие блоки профиля: 4 показателя и кольца «Уровень», «Удача», «В игре» ---------- */
  const RING_C = 188.5;   // длина окружности кольца (r=30)
  const ring = (key) => '<svg class="ring" viewBox="0 0 72 72" aria-hidden="true"><circle class="rt" cx="36" cy="36" r="30"/><circle class="rp" data-f="ring-' + key + '" cx="36" cy="36" r="30" transform="rotate(-90 36 36)" stroke-dasharray="' + RING_C + '" stroke-dashoffset="' + RING_C + '"/><text data-f="rt-' + key + '" x="36" y="36" dy=".36em" text-anchor="middle">–</text></svg>';
  const statHTML = (k, f) => '<div class="stat"><div class="k">' + k + '</div><div class="v" data-f="' + f + '">–</div></div>';
  const profileStatsHTML = () => '<div class="stats">' + statHTML('Прокрутов', 'spins') + statHTML('Баланс', 'balance') + statHTML('Поинты', 'points') + statHTML('Инвентарь', 'inv') + '</div>';
  const profileMetricsHTML = () => '<div class="metrics">' +
    '<div class="metric">' + ring('lvl') + '<div class="mi"><div class="mt">Уровень</div><div class="bar"><i data-f="xpbar"></i></div><div class="ms"><span data-f="xptxt"></span><span data-f="xpleft"></span></div></div></div>' +
    '<div class="metric">' + ring('luck') + '<div class="mi"><div class="mt">Удача</div><div class="ms2">Шанс выбить Мифический+</div><div class="ms2" data-f="streak"></div></div></div>' +
    '<div class="metric">' + ring('days') + '<div class="mi"><div class="mt">В игре</div><div class="ms2" data-f="daystxt"></div><div class="ms2" data-f="regtxt"></div></div></div></div>';
  const lvlInfo = (xp) => { let lvl = 1, need = 100; while (xp >= need) { xp -= need; lvl++; need = 100 + (lvl - 1) * 50; } return { lvl, xp, need }; };   // на следующий уровень нужно 100, 150, 200… XP
  const luckOf = (streak) => Math.min(100, 5 + streak * 10.6);   // база 5%, +10.6% за каждый выпавший подряд Мифический+; 100% — кольцо полное
  const parseReg = (v) => { if (v == null || v === '') return null; const n = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v); return isFinite(n) ? n : null; };
  const setRing = (root, key, pct, text) => {
    const c = $('[data-f="ring-' + key + '"]', root); if (c) c.style.strokeDashoffset = (RING_C * (1 - Math.max(0, Math.min(1, pct)))).toFixed(1);
    const t = $('[data-f="rt-' + key + '"]', root); if (t) t.textContent = text;
  };
  function fillProfile(root, v) {
    setCharts(root, v);
    const T = (k, s) => { const e = $('[data-f="' + k + '"]', root); if (e) e.textContent = s; };
    T('spins', fmt(v.spins)); T('balance', fmt(v.balance) + ' ₽'); T('points', fmt(v.points)); T('inv', fmt(v.inv));
    const L = v.lvl; setRing(root, 'lvl', L.xp / L.need, String(L.lvl)); $('[data-f="xpbar"]', root).style.width = Math.min(100, L.xp / L.need * 100).toFixed(1) + '%';
    T('xptxt', fmt(L.xp) + ' / ' + fmt(L.need) + ' XP'); T('xpleft', 'ещё ' + fmt(Math.max(0, L.need - L.xp)));
    setRing(root, 'luck', v.luck / 100, v.luck.toFixed(1) + '%'); T('streak', v.streak ? 'Серия подряд: ' + v.streak : 'Серии пока нет');
    setRing(root, 'days', v.days == null ? 0 : v.days / 375, v.days == null ? '—' : String(v.days));   // кольцо полное при 375 днях
    T('daystxt', 'Дней с регистрации'); T('regtxt', v.reg ? new Date(v.reg).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Дата регистрации неизвестна');
  }
  function ownVals() {   // данные своего профиля: из бота (если отдаёт), иначе считаем сами
    const m = S.me || {}, reg = parseReg(m.registered_at != null ? m.registered_at : m.user && (m.user.registered_at || m.user.created_at)), spins = m.spins != null ? m.spins : S.spins;
    return { name: (m.user && m.user.name) || 'Вы', seed: 'me', history: m.history, spins, balance: m.balance || 0, points: m.points || 0, inv: m.inventory != null ? m.inventory : S.cards,
      lvl: m.level != null ? { lvl: m.level, xp: m.xp || 0, need: m.xp_next || 100 } : lvlInfo(spins * 25),
      luck: m.luck != null ? +m.luck : luckOf(S.streak), streak: S.streak, reg, days: reg ? Math.max(0, Math.floor((Date.now() - reg) / 864e5)) : null };
  }

  /* ---------- кнопка «Назад» (Telegram): шторка игрока и график на весь экран ---------- */
  const backs = [];
  const onBack = () => { const f = backs[backs.length - 1]; if (f) f(); };
  function syncBack() { try { const b = tg && tg.BackButton; if (!b) return; b.offClick(onBack); if (backs.length) { b.onClick(onBack); b.show(); } else b.hide(); } catch (e) { /* ignore */ } }
  const pushBack = (f) => { backs.push(f); syncBack(); };
  const popBack = (f) => { const i = backs.lastIndexOf(f); if (i >= 0) backs.splice(i, 1); syncBack(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') onBack(); });

  /* ---------- графики «Баланс» и «Инвентарь»: мини в карточке профиля, по нажатию — подробный на весь экран ----------
     История берётся из ответа бота (поле history: {balance:[…], inventory:[…]}, точки — числа, [время, значение] или {t, v}); если бот её не отдаёт — рисуем тестовую. */
  const CH = { bal: { t: 'Баланс', u: ' ₽' }, inv: { t: 'Инвентарь', u: ' шт.' } };
  const synthC = {}; let gid = 0;
  const shortN = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' млн' : n >= 1e4 ? Math.round(n / 1e3) + ' тыс' : fmt(Math.round(n));
  const pctTxt = (d) => (d.abs >= 0 ? '+' : '−') + Math.abs(d.pct).toFixed(1).replace('.', ',') + '%';
  const delta = (p) => { const a = p[0].v, b = p[p.length - 1].v; return { abs: b - a, pct: a ? (b - a) / a * 100 : (b ? 100 : 0) }; };
  const rng = (p) => { let lo = Infinity, hi = -Infinity; p.forEach((q) => { lo = Math.min(lo, q.v); hi = Math.max(hi, q.v); }); if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); } const pad = (hi - lo) * .12; return [Math.max(0, lo - pad), hi + pad]; };
  const normSeries = (a) => a.map((p, i) => { const num = typeof p === 'number', arr = Array.isArray(p), t = num ? null : arr ? p[0] : (p.t != null ? p.t : p.ts), v = num ? p : arr ? p[1] : (p.v != null ? p.v : p.value); return { t: parseReg(t) || Date.now() - (a.length - 1 - i) * 864e5, v: +v || 0 }; });
  function synth(kind, end, seed) {   // 90 дней правдоподобной истории, заканчивающейся текущим значением
    const key = kind + '|' + seed + '|' + end; if (synthC[key]) return synthC[key];
    const r = seeded(kind + '|' + seed), n = 90, raw = []; let x = 1;
    for (let i = 0; i < n; i++) { x = kind === 'bal' ? Math.max(.12, x * (1 + (r() - .46) * .09 + (r() < .06 ? (r() - .3) * .25 : 0))) : Math.max(1, x + .4 + r() * 1.6 - (r() < .08 ? r() * 6 : 0)); raw.push(x); }
    const k = end / raw[n - 1], now = Date.now();
    return (synthC[key] = raw.map((v, i) => ({ t: now - (n - 1 - i) * 864e5, v: i === n - 1 ? end : Math.max(0, Math.round(v * k)) })));
  }
  const histOf = (v, k) => { const raw = v.history && v.history[k === 'bal' ? 'balance' : 'inventory']; return raw && raw.length > 1 ? { pts: normSeries(raw), fake: false } : { pts: synth(k, k === 'bal' ? v.balance : v.inv, v.seed || v.name), fake: true }; };
  function curve(P) {   // плавная монотонная кривая через точки
    const n = P.length, dx = [], m = [], t = []; if (n < 2) return '';
    for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; m[i] = (P[i + 1][1] - P[i][1]) / (dx[i] || 1); }
    t[0] = m[0]; t[n - 1] = m[n - 2]; for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) { if (!m[i]) { t[i] = t[i + 1] = 0; continue; } const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b; if (s > 9) { const q = 3 / Math.sqrt(s); t[i] = q * a * m[i]; t[i + 1] = q * b * m[i]; } }
    let d = 'M' + P[0][0].toFixed(1) + ' ' + P[0][1].toFixed(1);
    for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += 'C' + (P[i][0] + h).toFixed(1) + ' ' + (P[i][1] + t[i] * h).toFixed(1) + ' ' + (P[i + 1][0] - h).toFixed(1) + ' ' + (P[i + 1][1] - t[i + 1] * h).toFixed(1) + ' ' + P[i + 1][0].toFixed(1) + ' ' + P[i + 1][1].toFixed(1); }
    return d;
  }
  const chartHTML = (k) => '<button type="button" class="mchart" data-chart="' + k + '"><div class="mc-h"><span>' + CH[k].t + '</span><b class="mc-d"></b></div><div class="mc-v"></div><div class="mc-g"></div><div class="mc-f"><span>30 дн.</span><span>Подробнее ›</span></div></button>';
  const profileChartsHTML = () => '<div class="mcharts">' + chartHTML('bal') + chartHTML('inv') + '</div>';
  function setCharts(root, v) {
    ['bal', 'inv'].forEach((k) => {
      const el = $('[data-chart="' + k + '"]', root); if (!el) return;
      el.onclick = () => openChart(k, v, el);
      const val = k === 'bal' ? v.balance : v.inv, sig = (v.seed || v.name) + '|' + val; if (el.dataset.sig === sig) return; el.dataset.sig = sig;   // перерисовываем только при смене данных
      const p = histOf(v, k).pts.slice(-30), [lo, hi] = rng(p), W = 120, H = 50, id = 'mg' + (++gid), d = delta(p);
      const P = p.map((q, i) => [i / (p.length - 1) * W, H - 4 - (q.v - lo) / (hi - lo) * (H - 10)]), ln = curve(P), e = P[P.length - 1];
      $('.mc-v', el).textContent = fmt(val) + CH[k].u; const dd = $('.mc-d', el); dd.textContent = (d.abs >= 0 ? '▲ ' : '▼ ') + pctTxt(d); dd.classList.toggle('dn', d.abs < 0);
      $('.mc-g', el).innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
        '<line x1="0" x2="' + W + '" y1="12.5" y2="12.5"/><line x1="0" x2="' + W + '" y1="37.5" y2="37.5"/><path d="' + ln + 'L' + W + ' ' + H + 'L0 ' + H + 'Z" fill="url(#' + id + ')"/><path class="la" d="' + ln + '"/></svg><i class="mc-dot" style="top:' + (e[1] / H * 100).toFixed(1) + '%"></i>';
    });
  }
  let fsOpen = false, fsRedraw = null;
  function openChart(k, v, src) {
    const fs = $('#fs'), h = histOf(v, k), C = CH[k]; let days = 30;
    fs.innerHTML = '<div class="sh-top"><button class="sh-back">‹ Назад</button><span>' + C.t + ' · ' + esc(nick(v.name)) + '</span></div><div class="fs-b"><div class="fs-v"></div><div class="fs-d"></div><div class="seg">' +
      [7, 30, 90].map((n) => '<button data-n="' + n + '">' + n + ' дн.</button>').join('') + '</div><div class="fs-c"></div><div class="stats"></div>' + (h.fake ? '<p class="sub" style="margin:12px 0 0">История пока тестовая.</p>' : '') + '</div>';
    const V = $('.fs-v', fs), D = $('.fs-d', fs), box = $('.fs-c', fs), st = $('.stats', fs); let pts = [], X, Y, raf = 0, base = '';
    const val = (n) => fmt(Math.round(n)) + C.u, long = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    function sel(i) {   // курсор на точке: значение и дата в заголовке
      const q = pts[i], cl = $('.cl', box); if (!q || !cl) return;
      cl.setAttribute('x1', X(i)); cl.setAttribute('x2', X(i)); $$('.cd', box).forEach((c) => { c.setAttribute('cx', X(i)); c.setAttribute('cy', Y(q.v)); });
      V.textContent = val(q.v); D.textContent = i === pts.length - 1 ? base : long(q.t);
    }
    function draw() {
      cancelAnimationFrame(raf); pts = h.pts.slice(-days); const n = pts.length, W = box.clientWidth, H = box.clientHeight, [lo, hi] = rng(pts), T = 14, B = 24, id = 'fg' + (++gid);
      X = (i) => i / (n - 1) * W; Y = (q) => T + (1 - (q - lo) / (hi - lo)) * (H - T - B);
      const ln = curve(pts.map((q, i) => [X(i), Y(q.v)])), d = delta(pts); let g = '';
      for (let f = 0; f <= 3; f++) { const q = lo + (hi - lo) * f / 3, y = Y(q); g += '<line x1="0" x2="' + W + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/><text x="0" y="' + (y - 5).toFixed(1) + '">' + shortN(q) + '</text>'; }
      [0, 1 / 3, 2 / 3, 1].forEach((f) => { const i = Math.round((n - 1) * f); g += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (f === 0 ? 'start' : f === 1 ? 'end' : 'middle') + '">' + new Date(pts[i].t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') + '</text>'; });
      box.innerHTML = '<svg width="' + W + '" height="' + H + '"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="c' + id + '"><rect class="cr" x="0" y="-20" width="0" height="' + (H + 40) + '"/></clipPath></defs><g class="gr">' + g + '</g>' +
        '<g clip-path="url(#c' + id + ')"><path d="' + ln + 'L' + W + ' ' + (H - B) + 'L0 ' + (H - B) + 'Z" fill="url(#' + id + ')"/><path class="fl" d="' + ln + '"/></g><line class="cl" y1="' + T + '" y2="' + (H - B) + '"/><circle class="cd ch" r="11"/><circle class="cd" r="4.5"/></svg>';
      const cr = $('.cr', box), t0 = performance.now(), dur = REDUCED ? 0 : 900, cur = $$('.cl,.cd', box), vs = pts.map((q) => q.v);
      cur.forEach((e) => { e.style.opacity = 0; });
      const step = (t) => { const q = dur ? Math.min(1, (t - t0) / dur) : 1; cr.setAttribute('width', (W * (1 - Math.pow(1 - q, 3)) + 2).toFixed(1)); if (q < 1) raf = requestAnimationFrame(step); else cur.forEach((e) => { e.style.opacity = ''; }); };
      step(t0);
      base = (d.abs >= 0 ? '▲ +' : '▼ −') + val(Math.abs(d.abs)) + ' (' + pctTxt(d) + ') за ' + days + ' дн.';
      st.innerHTML = [['Сейчас', val(vs[n - 1])], ['Изменение', (d.abs >= 0 ? '+' : '−') + val(Math.abs(d.abs))], ['Максимум', val(Math.max.apply(null, vs))], ['Минимум', val(Math.min.apply(null, vs))]].map((x) => '<div class="stat"><div class="k">' + x[0] + '</div><div class="v">' + x[1] + '</div></div>').join('');
      sel(n - 1); $$('.seg button', fs).forEach((b) => b.classList.toggle('on', +b.dataset.n === days));
    }
    const at = (e) => { const r = box.getBoundingClientRect(); sel(Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - r.left) / r.width * (pts.length - 1))))); };
    box.onpointerdown = box.onpointermove = at; box.onpointerleave = box.onpointercancel = () => sel(pts.length - 1); box.onpointerup = (e) => { if (e.pointerType !== 'mouse') sel(pts.length - 1); };
    $$('.seg button', fs).forEach((b) => b.addEventListener('click', () => { days = +b.dataset.n; haptic('light'); draw(); }));
    $('.sh-back', fs).addEventListener('click', closeChart);
    const r = src && src.getBoundingClientRect(); fs.style.transformOrigin = r ? (r.left + r.width / 2) + 'px ' + (r.top + r.height / 2) + 'px' : '50% 50%';   // график «вырастает» из нажатой плитки
    fs.classList.add('on'); fsOpen = true; fsRedraw = draw; draw(); haptic('light'); pushBack(closeChart);
  }
  function closeChart() { if (!fsOpen) return; fsOpen = false; fsRedraw = null; $('#fs').classList.remove('on'); popBack(closeChart); }
  window.addEventListener('resize', () => { if (fsRedraw) fsRedraw(); });

  const AV = { url: store.get('pr_avatar') };   // своя аватарка (пока хранится на устройстве)
  const BG_VIDEO = '<video class="pcard-video" muted loop playsinline preload="auto" autoplay><source src="profile-bg.webm" type="video/webm"><source src="profile-bg.mp4" type="video/mp4"></video>';
  function buildProfile(root) {
    root.innerHTML = '<h2 style="margin-top:0">Профиль</h2><div class="pgrid"><div class="pcard">' + BG_VIDEO + '<div class="who"><div class="avw"><div class="av"></div><button type="button" class="avedit" aria-label="Сменить аватарку" hidden><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2.5l2.5 2.5L5.5 13 2 14l1-3.5z"/></svg></button><input class="avfile" type="file" accept="image/*" hidden></div><div><div class="pn"></div><div class="pi"></div></div></div>' +
      profileStatsHTML() + profileChartsHTML() + '</div>' + profileMetricsHTML() + '</div>';
    const vid = $('.pcard-video', root);
    if (window.PHONERAY_PROFILE_BG === 'animation') { vid.remove(); profileFx($('.pcard', root)); }   // вместо видео — анимация на canvas
    else if (!videoPlays()) vid.removeAttribute('autoplay');                                            // видео выключено или анимации не «вкл»: стоит
    const tu = tg && tg.initDataUnsafe && tg.initDataUnsafe.user; let hold = false;   // hold: пока кольца сброшены, не перезаписываем их (чтобы они плавно заполнились)
    function paint() {
      const m = S.me || { user: { name: 'Игрок', id: '—' }, balance: 0, points: 0 };
      const av = $('.av', root), pic = AV.url || (tu && tu.photo_url); av.textContent = pic ? '' : (m.user.name || '?')[0].toUpperCase();
      if (av._p !== pic) { av._p = pic; av.style.backgroundImage = pic ? 'url(' + pic + ')' : ''; }
      $('.avedit', root).hidden = !(DEMO || (S.me && S.me.can_avatar));   // карандаш виден только с разрешением владельца (в тестовом режиме — всегда)
      $('.pn', root).textContent = nick(m.user.name); $('.pi', root).textContent = DEMO ? 'Тестовый режим · без регистрации' : 'ID ' + m.user.id;
      if (!hold) fillProfile(root, ownVals());
    }
    const fin = $('.avfile', root); $('.avedit', root).addEventListener('click', () => fin.click());
    fin.addEventListener('change', () => {   // выбранное фото обрезается по центру в квадрат 256×256 и показывается кружком
      const f = fin.files && fin.files[0]; fin.value = ''; if (!f) return;
      const fr = new FileReader(); fr.onerror = () => toast('Не удалось открыть фото', 'bad');
      fr.onload = () => { const im = new Image(); im.onerror = () => toast('Не удалось открыть фото', 'bad');
        im.onload = () => { const s = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 256, 256);
          AV.url = c.toDataURL('image/jpeg', .88); store.set('pr_avatar', AV.url); paint(); haptic('success'); toast('Аватарка обновлена'); };
        im.src = fr.result; };
      fr.readAsDataURL(f);
    });
    const play = (on) => { if (!vid.isConnected) return; if (on && videoPlays()) { const r = vid.play(); if (r && r.catch) r.catch(() => {}); } else vid.pause(); };
    return { onShow: async () => {
      play(true); hold = true; $$('[data-chart]', root).forEach((e) => { e.dataset.sig = ''; }); $$('.rp', root).forEach((e) => { e.style.strokeDashoffset = RING_C; }); $('[data-f="xpbar"]', root).style.width = '0%';
      await refreshMe(); requestAnimationFrame(() => requestAnimationFrame(() => { hold = false; paint(); }));
    }, onHide: () => play(false), onTick: paint };
  }

  /* ---------- профиль другого игрока (открывается по нажатию на строку в топе) ---------- */
  let sheetOpen = false;
  function seeded(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h = Math.imul(h ^ h >>> 15, h | 1); h ^= h + Math.imul(h ^ h >>> 7, h | 61); return ((h ^ h >>> 14) >>> 0) / 4294967296; }; }
  async function openPlayer(x, place) {
    const name = x[0] || 'Игрок', rnd = seeded(String(name)); let st = null, fake = true;
    if (!DEMO && x[3] != null) { const d = await api('/api/player/' + x[3]); if (d && d.ok) { st = d; fake = false; } }
    if (!st) { const bi = Math.min(11, 3 + (rnd() * 3 | 0) + (place <= 3 ? 3 : place <= 6 ? 1 : 0)); st = { balance: x[1], points: rnd() * 12 | 0, spins: 60 + (rnd() * 500 | 0), best: RAR[bi][0] }; st.cards = Math.round(st.spins * .8); }
    const stk = fake ? (place <= 3 ? 2 + (rnd() * 3 | 0) : rnd() * 3 | 0) : (st.streak || 0), dd = 30 + (rnd() * 420 | 0), reg = fake ? Date.now() - dd * 864e5 : parseReg(st.registered_at);
    const pv = { name, seed: String(name), history: st.history, spins: st.spins || 0, balance: st.balance || 0, points: st.points || 0, inv: st.inventory != null ? st.inventory : (st.cards || 0),
      lvl: st.level != null ? { lvl: st.level, xp: st.xp || 0, need: st.xp_next || 100 } : lvlInfo((st.spins || 0) * 25),
      luck: st.luck != null ? +st.luck : luckOf(stk), streak: stk, reg, days: reg ? Math.max(0, Math.floor((Date.now() - reg) / 864e5)) : null };
    const sh = $('#sheet');
    sh.innerHTML = '<div class="sh-top"><button class="sh-back">‹ Назад</button><span>Профиль игрока</span></div><div class="sh-body"><div class="pgrid"><div class="pcard">' + (window.PHONERAY_PROFILE_BG === 'animation' ? '' : BG_VIDEO) +
      '<div class="who"><div class="av">' + esc(name[0].toUpperCase()) + '</div><div><div class="pn">' + esc(nick(name)) + '</div><div class="pi">Место #' + place + (fake ? ' · тестовые данные' : '') + '</div></div>' +
      (place <= 3 ? '<span class="pbadge">' + badge(place) + '</span>' : '') + '</div>' + profileStatsHTML() + profileChartsHTML() + '</div>' + profileMetricsHTML() + '</div></div>';
    requestAnimationFrame(() => requestAnimationFrame(() => fillProfile(sh, pv)));
    $('.sh-back', sh).addEventListener('click', () => closePlayer());
    sh.scrollTop = 0; sh.classList.add('on'); sheetOpen = true; haptic('light');
    const v = $('.pcard-video', sh); if (v && videoPlays()) { const r = v.play(); if (r && r.catch) r.catch(() => {}); } else if (v) v.removeAttribute('autoplay');
    pushBack(closePlayer);
  }
  function closePlayer() {
    if (!sheetOpen) return; sheetOpen = false;
    const sh = $('#sheet'), v = $('.pcard-video', sh); sh.classList.remove('on'); if (v) v.pause();
    popBack(closePlayer);
  }

  /* ---------- настройки: вкладка «Настройки» и приветствие при первом запуске ---------- */
  const videoPlays = () => CFG.video && CFG.anim === 'on';
  const saveCfg = () => store.set('pr_cfg', CFG);
  function applyCfg() {   // применяет настройки сразу, без перезагрузки
    REDUCED = CFG.anim !== 'on';
    const c = document.documentElement.classList;
    c.remove('anim-on', 'anim-reduced', 'anim-off'); c.add('anim-' + CFG.anim); c.toggle('no-blur', !CFG.blur); c.toggle('no-video', !CFG.video);
    $$('.pcard-video').forEach((v) => { if (videoPlays() && v.closest('.page.on, .sheet.on')) { const r = v.play(); if (r && r.catch) r.catch(() => {}); } else v.pause(); });
    $$('svg.clk').forEach((s) => { try { if (REDUCED) s.pauseAnimations(); else s.unpauseAnimations(); } catch (e) { /* нет поддержки */ } });
    if (REDUCED) $$('canvas').forEach((cv) => { const x = cv.getContext('2d'); if (x) { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.restore(); } });
  }
  const ANIM_OPTS = [['on', 'Вкл', 'Все эффекты и движение'], ['reduced', 'Уменьшить', 'Проще и без мелких деталей'], ['off', 'Выкл', 'Совсем без анимаций']];
  const CFG_ROWS = [['haptic', 'Вибрация', 'Отклик при нажатиях'], ['video', 'Видео на фоне профиля', 'Живой фон карточки профиля'], ['blur', 'Размытие на карточках', 'Выключите, если приложение тормозит'], ['live', 'Автообновление данных', 'Цифры на главной обновляются сами']];
  const cfgHTML = (tut) => '<div class="cfgbox"><div class="cfgrow"><div class="cfgt"><b>Анимации</b><span>Эффекты и движение в приложении</span></div><button type="button" class="dd-b"><span class="dd-v"></span>' + CHEV + '</button></div>' +
    '<div class="dd-l"><div class="dd-w">' + ANIM_OPTS.map((o) => '<button type="button" class="dd-o" data-v="' + o[0] + '"><b>' + o[1] + '</b><span>' + o[2] + '</span></button>').join('') + '</div></div>' +
    CFG_ROWS.concat(tut ? [['tutorial', 'Обучение', 'Пошаговый показ всех возможностей после приветствия']] : []).map((r) => '<div class="cfgrow"><div class="cfgt"><b>' + r[1] + '</b><span>' + r[2] + '</span></div><button type="button" class="sw" role="switch" data-k="' + r[0] + '"><i></i></button></div>').join('') + '</div>';
  function cfgBind(box) {
    const sync = () => {
      $('.dd-v', box).textContent = ANIM_OPTS.find((o) => o[0] === CFG.anim)[1]; $$('.dd-o', box).forEach((b) => b.classList.toggle('on', b.dataset.v === CFG.anim));
      $$('.sw', box).forEach((b) => { const on = !!CFG[b.dataset.k]; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    };
    $('.dd-b', box).addEventListener('click', () => { box.classList.toggle('dd-open'); haptic('light'); });
    $$('.dd-o', box).forEach((b) => b.addEventListener('click', () => { CFG.anim = b.dataset.v; saveCfg(); applyCfg(); sync(); box.classList.remove('dd-open'); haptic('light'); }));
    $$('.sw', box).forEach((b) => b.addEventListener('click', () => { CFG[b.dataset.k] = !CFG[b.dataset.k]; saveCfg(); applyCfg(); sync(); haptic('light'); }));
    sync(); return sync;
  }
  function buildSettings(root) {
    root.innerHTML = '<h2 style="margin-top:0">Настройки</h2><p class="sub">Подстрой приложение под себя. Всё сохраняется на этом устройстве.</p>' + cfgHTML() + '<div class="cfgbtns"><button type="button" class="wbtn ghost">Показать приветствие ещё раз</button><button type="button" class="wbtn ghost">Пройти обучение заново</button></div>';
    const sync = cfgBind($('.cfgbox', root)); const bt = $$('.wbtn', root); bt[0].addEventListener('click', () => { haptic('light'); showWelcome(); }); bt[1].addEventListener('click', () => { haptic('light'); runTutorial(); });
    return { onShow: sync };
  }
  function showWelcome() {   // две плашки: настройка → благодарность и подсказка, где всё поменять
    if ($('#welcome')) return;
    const w = document.createElement('div'); w.id = 'welcome'; w.innerHTML = '<div class="wbg"><i></i><i></i><i></i></div><div class="wbox"></div>';
    const box = $('.wbox', w);
    function step2() {
      box.innerHTML = '<div class="wstep mid"><div class="wh"><h1>Спасибо!</h1><p>Спасибо, что потратил минуту — теперь ТМА подстроен под тебя. Настройки сохранены на этом устройстве.</p></div>' +
        '<div class="wnote"><p>Изменить их можно в любой момент: открой вкладку «Настройки» в меню наверху.</p><div class="wnav"><span>Главная</span><span>Рулетка</span><span>Топ</span><span>Профиль</span><span class="hl">Настройки</span></div></div><button type="button" class="wbtn">Понял</button></div>';
      $('.wbtn', box).addEventListener('click', () => { CFG.done = true; saveCfg(); haptic('success'); w.classList.add('out'); setTimeout(() => w.remove(), 450); if (CFG.tutorial) setTimeout(runTutorial, 650); });
    }
    box.innerHTML = '<div class="wstep"><div class="wh"><h1>Здравствуй!</h1><p>Пожалуйста, настрой всё под себя, чтобы тебе было максимально удобно пользоваться ТМА.</p><small>В будущем ты сможешь их изменить</small></div><div class="wbody">' + cfgHTML(true) + '</div><button type="button" class="wbtn">Далее &gt;</button></div>';
    cfgBind($('.cfgbox', box)); $('.wbtn', box).addEventListener('click', () => { haptic('light'); step2(); });
    document.body.appendChild(w);
  }

  /* ---------- обучение: рамка берёт нужное место, снизу объяснение; пропустить нельзя, пока оно идёт ---------- */
  let tut = null;
  const tutBack = () => {};   // кнопка «Назад» Telegram во время обучения ничего не делает
  const R = (s) => (typeof s === 'function' ? s() : s ? $(s) : null);
  const waitFor = async (s, ms = 3000) => { for (let t = 0; t < ms; t += 50) { const e = R(s); if (e) return e; await sleep(50); } return null; };
  const clk = async (s, wait = 600) => { const e = await waitFor(s, 2000); if (e) { e.click(); await sleep(wait); } };
  const topTo = (k) => async () => { const b = $('#page-top .tops button[data-k="' + k + '"]'); if (b && !b.classList.contains('on')) { b.click(); await sleep(650); } };
  const rowN = (n) => () => $('#page-top .rows .it:nth-child(' + n + ')');
  const nstat = (n) => '#page-profile .pcard .stats .stat:nth-child(' + n + ')';
  const cfgRow = (k) => () => { const b = $('#page-settings .sw[data-k="' + k + '"]'); return b && b.closest('.cfgrow'); };
  const tapNav = (id, text) => ({ tap: '#nav button[data-tab="' + id + '"]', title: 'Идём дальше', text });
  const TUT_STEPS = () => {
    const H = (o) => Object.assign({ tab: 'home' }, o), L = (o) => Object.assign({ tab: 'roll' }, o), T = (o) => Object.assign({ tab: 'top' }, o), P = (o) => Object.assign({ tab: 'profile' }, o), C = (o) => Object.assign({ tab: 'settings' }, o);
    return [
      H({ title: 'Добро пожаловать!', btn: 'Начать', text: 'Сейчас я шаг за шагом покажу всё приложение: от главной страницы до настроек. Нужное место будет обведено рамкой, а объяснение появится снизу. Я сам буду листать и переключать вкладки. В конце каждой вкладки попрошу нажать на подсвеченное место — остальные нажатия пока не работают. Пропустить обучение нельзя, но оно короткое.' }),
      H({ el: '#balChip', title: 'Баланс', text: 'Твои деньги в боте (₽). Растут, когда ты продаёшь карточки, и тратятся на покупки и улучшения. Эта плашка всегда сверху, на любой вкладке.' }),
      H({ el: '#ptsChip', title: 'Поинты 🌐', text: 'Очки для перков — улучшений в боте. Перки делятся на три ветки: 🎯 Лут, ⏱ Время и 🎛 Контроль. Каждый уровень любого перка стоит 1 поинт.' }),
      H({ el: '#nav', title: 'Меню', text: 'Пять вкладок: Главная, Рулетка, Топ, Профиль и Настройки. Меню можно листать пальцем, если вкладки не помещаются. Пройдём их по порядку.' }),
      H({ el: '#page-home .hero', title: 'Главная · баннер', text: 'Визитка приложения: название, текущий сезон и кнопка «Крутить», которая сразу ведёт в рулетку. Фон живой: радар, сеть точек и расходящиеся кольца.' }),
      H({ el: '#page-home .live', title: 'Данные в реальном времени', text: 'Эта карточка сама обновляется каждые 5 секунд. Мигающая точка в заголовке — знак, что данные живые. Ниже разберём каждое число.' }),
      H({ el: '#page-home .lgrid .lc:nth-child(1)', title: 'Игроков в боте', text: 'Сколько всего людей хотя бы раз запускали бота.' }),
      H({ el: '#page-home .lgrid .lc:nth-child(2)', title: 'Сейчас играют', text: 'Сколько игроков за последние 5 минут вводили команды или нажимали кнопки бота. Число растёт и падает вместе с активностью.' }),
      H({ el: '#page-home .lgrid .lc:nth-child(3)', title: 'Игроков в команде', text: 'Сколько игроков получили от владельца роль: модератор, администратор, проверяющий, агент или контент-менеджер. Эти люди следят за порядком в боте.' }),
      H({ el: '#page-home .lgrid .lc:nth-child(4)', title: 'Пинг бота', text: 'Время ответа бота в миллисекундах. Чем меньше число, тем быстрее бот реагирует: до 100 мс — отлично, больше секунды — бот «задумался».' }),
      H({ el: '#page-home .grid2', title: 'Ярлыки рулетки', text: 'Две плитки: «Телефон» и «Деталь для ПК». У каждой свой таймер перезарядки. «Готово» — можно крутить, время вида ЧЧ:ММ:СС — сколько осталось ждать. Нажмёшь на плитку — откроется рулетка.' }),
      H({ el: '#page-home .card', title: 'Как играть', text: 'Шпаргалка из трёх пунктов: крутите «Тел» и «Пк», смотрите на редкость карточки (от Мусора до Уникального) и зарабатывайте — продавайте карточки, улучшайте их и собирайте ПК в боте.' }),
      tapNav('roll', 'Главная осмотрена. Нажми на подсвеченную вкладку «Рулетка».'),

      L({ el: '#page-roll .seg', title: 'Рулетка · Тел и Пк', text: 'Переключатель двух рулеток: «Тел» выбивает телефоны, «Пк» — детали для компьютера. Таймеры у них отдельные. Я сейчас сам нажму «Пк», чтобы ты увидел переключение.', pre: () => clk('#page-roll .seg button[data-k="pc"]', 350), post: () => clk('#page-roll .seg button[data-k="tel"]', 200) }),
      L({ el: '#page-roll .slot', title: 'Окно результата', text: 'Сюда выпадает карточка: название, цвет редкости и подпись. До прокрутки здесь «Готовы?». Редкостей 12, от слабой к сильной: Мусор, Необычный, Редкий, Эпический, Легендарный, Мифический, Хроматический, Коллекционный, Секретный, Космический, Экзотический, Уникальный. Чем выше, тем дороже.' }),
      L({ el: '#page-roll .spinwrap', title: 'Кнопка «Крутить»', text: 'Нажми — карточка выпадет и сразу попадёт в инвентарь бота. Во время прокрутки вокруг кнопки летят искры. Пока идёт перезарядка, кнопка серая и показывает «Ждём ЧЧ:ММ:СС»: кольцо вокруг часов — прогресс ожидания.' }),
      tapNav('top', 'Рулетка осмотрена. Нажми на подсвеченную вкладку «Топ».'),

      T({ el: '#page-top .tops', title: 'Топ · рейтинги', text: 'Четыре рейтинга: Игроки, Инвентарь, Кланы и Уровни. Белая плашка показывает выбранный. Сейчас я по очереди открою каждый.' }),
      T({ pre: topTo('bal'), el: rowN(1), title: 'Игроки · по балансу', text: 'Слева место, затем аватарка, ник (до 9 символов) и сумма в ₽. Первые три места получают щит и свой живой фон. Твоя строка помечена «(вы)». Нажми на любого игрока — откроется его профиль.' }),
      T({ pre: async () => { await topTo('bal')(); const b = $$('#page-top .rows .row:not(.me)')[1]; if (b) { b.click(); await waitFor('#sheet.on .pcard', 4000); await sleep(700); } }, el: '#sheet .pcard', title: 'Профиль игрока', text: 'Так выглядит профиль любого игрока из топа: те же показатели и графики, что и у тебя. Кнопка «Назад» вверху возвращает в топ. Что значит каждая цифра, я объясню на твоём профиле.', post: async () => { closePlayer(); await sleep(300); } }),
      T({ pre: topTo('inv'), el: rowN(1), title: 'Инвентарь · по числу карточек', text: 'Здесь выше тот, у кого в инвентаре больше карточек (шт.). У первых трёх мест фоны свои, не такие, как в других топах.' }),
      T({ pre: topTo('clan'), el: rowN(1), title: 'Кланы · по опыту', text: 'Справа — XP: весь опыт, который игроки внесли в клан за всё время. Под названием: уровень клана и число участников. Вклад каждого игрока не показывается.' }),
      T({ pre: async () => { await topTo('clan')(); const r = $('#page-top .rows .it:nth-child(1) .row'); if (r) { r.click(); await sleep(600); } }, el: rowN(1), title: 'Состав клана', text: 'Нажми на клан — раскроется список всех его участников. Главу клана отмечает подпись «Глава». Нажми на клан ещё раз, чтобы свернуть.', post: async () => { const it = $('#page-top .rows .it.open'); if (it) { $('.row', it).click(); await sleep(300); } } }),
      T({ pre: topTo('lvl'), el: rowN(1), title: 'Уровни · по уровню игрока', text: 'Рейтинг по уровню (ур.). Уровень растёт от опыта: на следующий нужно сначала 100 XP, потом 150, 200 и так далее.' }),
      tapNav('profile', 'Топ осмотрен. Нажми на подсвеченную вкладку «Профиль».'),

      P({ el: '#page-profile .who', title: 'Профиль · визитка', text: 'Аватарка, ник (до 9 символов) и твой ID. За карточкой — живой фон, его можно выключить в настройках.' }),
      P({ el: () => { const b = $('#page-profile .avedit'); return b && !b.hidden ? b : null; }, skip: () => { const b = $('#page-profile .avedit'); return !b || b.hidden; }, title: 'Карандаш ✏️', text: 'Нажми на карандаш и выбери фото из галереи — оно встанет на аватарку кружком. Карандаш доступен только тем, кому его выдал владелец бота.' }),
      P({ el: nstat(1), title: 'Прокрутов', text: 'Сколько раз ты крутил рулетку «Тел» и «Пк» в сумме.' }),
      P({ el: nstat(2), title: 'Баланс', text: 'Твои деньги в ₽ — то же число, что в плашке наверху.' }),
      P({ el: nstat(3), title: 'Поинты', text: 'Очки 🌐 для перков. Тратятся в боте на улучшения веток Лут, Время и Контроль.' }),
      P({ el: nstat(4), title: 'Инвентарь', text: 'Сколько карточек у тебя сейчас в инвентаре. По этому числу строится топ «Инвентарь».' }),
      P({ el: '#page-profile [data-chart="bal"]', title: 'График «Баланс»', text: 'Как менялся баланс за 30 дней. ▲ или ▼ с процентом — рост или падение за период, белая точка — сегодняшнее значение. Рядом такой же график для инвентаря. Сейчас я сам открою подробный.' }),
      P({ pre: () => clk('#page-profile [data-chart="bal"]', 1000), el: '.fs .fs-c', title: 'Подробный график', text: 'Води пальцем (или мышью) по графику: вверху появятся значение и дата выбранной точки. Если отпустить, вернётся сегодняшнее значение.' }),
      P({ el: '.fs .seg', title: 'Период', text: 'Кнопки 7, 30 и 90 дней меняют отрезок времени, который показывает график.' }),
      P({ el: '.fs .stats', title: 'Итоги периода', text: 'Сейчас — текущее значение, Изменение — насколько оно выросло или упало за период, Максимум и Минимум — самое высокое и самое низкое значение за период.', post: async () => { closeChart(); await sleep(350); } }),
      P({ el: '#page-profile .metric:nth-child(1)', title: 'Уровень', text: 'Кольцо и полоса показывают, сколько опыта набрано до следующего уровня; ниже — набрано XP и сколько осталось. Опыт даётся за действия в боте.' }),
      P({ el: '#page-profile .metric:nth-child(2)', title: 'Удача', text: 'Шанс выбить Мифический и выше. База — 5%, и +10,6% за каждую карточку такой редкости, выпавшую подряд. Полное кольцо — 100%. Ниже виден текущий счётчик подряд.' }),
      P({ el: '#page-profile .metric:nth-child(3)', title: 'В игре', text: 'Сколько дней прошло с твоей регистрации и дата регистрации. Кольцо показывает прогресс по дням.' }),
      tapNav('settings', 'Профиль осмотрен. Нажми на подсвеченную вкладку «Настройки».'),

      C({ el: '#page-settings .cfgbox .cfgrow:first-child', title: 'Настройки · анимации', text: 'Здесь можно сделать приложение проще или быстрее. Первый пункт — уровень анимаций. Сейчас раскрою список.' }),
      C({ pre: () => clk('#page-settings .dd-b', 450), el: '#page-settings .dd-l', title: 'Вкл, Уменьшить, Выкл', text: 'Вкл — все эффекты. Уменьшить — проще и без мелких деталей: нет фоновых анимаций, видео и пульсаций, остаются только короткие появления. Выкл — совсем без анимаций.', post: async () => { if ($('#page-settings .cfgbox.dd-open')) { await clk('#page-settings .dd-b', 300); } } }),
      C({ el: cfgRow('haptic'), title: 'Вибрация', text: 'Лёгкий отклик телефона при нажатиях и результатах. Выключи, если мешает.' }),
      C({ el: cfgRow('video'), title: 'Видео на фоне профиля', text: 'Живой фон на карточке профиля. Выключи, чтобы фон был простым.' }),
      C({ el: cfgRow('blur'), title: 'Размытие на карточках', text: 'Красивое размытие фона за плашками. Если приложение тормозит, особенно на слабых устройствах, выключи.' }),
      C({ el: cfgRow('live'), title: 'Автообновление данных', text: 'Цифры на главной обновляются сами каждые 5 секунд. Выключи, чтобы экономить трафик и заряд.' }),
      C({ el: '#page-settings .cfgbtns', title: 'Приветствие и обучение', text: 'Первая кнопка снова покажет приветствие с настройками, вторая запустит это обучение заново.' }),
      C({ title: 'Это всё!', btn: 'Завершить', text: 'Теперь ты знаешь, как устроено приложение. Крути рулетку, поднимайся в топах и вступай в кланы. Удачи!' }),
    ];
  };
  function tutPlace(r) {
    const h = tut.hole;
    if (!r || (!r.width && !r.height)) { h.classList.add('none'); h.style.cssText = 'left:50%;top:50%;width:0;height:0'; return; }
    h.classList.remove('none'); h.style.left = (r.left - 6) + 'px'; h.style.top = (r.top - 6) + 'px'; h.style.width = (r.width + 12) + 'px'; h.style.height = (r.height + 12) + 'px';
  }
  async function tutShow(i) {
    const T = tut; if (!T) return; const my = ++T.tok; T.busy = true;
    if (T.cur && T.cur.post) { try { await T.cur.post(); } catch (e) { /* не страшно */ } }
    T.cur = null; if (my !== T.tok || tut !== T) return;
    const s = T.steps[i]; T.i = i;
    if (s.skip && s.skip()) { tutShow(i + 1); return; }
    T.cur = s; T.allow = null; T.moving = true;
    try { if (s.tab && S.tab !== s.tab) { go(s.tab); await sleep(260); } if (s.pre) await s.pre(); } catch (e) { /* покажем шаг как есть */ }
    if (my !== T.tok || tut !== T) return;
    const sel = s.el || s.tap, el = sel ? await waitFor(sel, 2500) : null, tap = !!(s.tap && el), last = i === T.steps.length - 1;
    T.res = sel || null; T.el = el;
    T.card.innerHTML = '<div class="tut-n">Шаг ' + (i + 1) + ' из ' + T.steps.length + '</div><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p><div class="tut-foot"><span class="tut-hint">' + (tap ? '👆 Нажми на подсвеченное место' : '') + '</span>' + (tap ? '' : '<button type="button" class="wbtn tut-next">' + (s.btn || 'Далее') + '</button>') + '</div>';
    T.card.classList.remove('up'); T.card.style.animation = 'none'; void T.card.offsetWidth; T.card.style.animation = '';
    const ch = T.card.offsetHeight;
    if (el && !el.closest('.top, .nav')) {   // нужное место прокручиваем в видимую часть над карточкой
      let p = el.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
      const r = el.getBoundingClientRect(), minTop = $('#nav').getBoundingClientRect().bottom + 10, maxBottom = innerHeight - ch - 24;
      const d = r.top < minTop ? r.top - minTop : r.bottom > maxBottom ? Math.min(r.bottom - maxBottom, r.top - minTop) : 0;
      if (p && Math.abs(d) > 2) { p.scrollBy({ top: d, behavior: CFG.anim === 'on' ? 'smooth' : 'auto' }); await sleep(CFG.anim === 'on' ? 380 : 40); }
    }
    if (my !== T.tok || tut !== T) return;
    const r2 = el ? el.getBoundingClientRect() : null;
    if (r2 && innerHeight - 20 - ch < r2.bottom && r2.top >= ch + 30) T.card.classList.add('up');   // снизу не помещается — переносим вверх
    T.hole.classList.add('mv'); tutPlace(r2); T.allow = tap ? el : null;
    setTimeout(() => { if (tut === T && my === T.tok) { T.hole.classList.remove('mv'); T.moving = false; T.busy = false; } }, 340);
  }
  function tutNext() {
    const T = tut; if (!T || T.busy) return;
    if (T.i + 1 < T.steps.length) tutShow(T.i + 1); else tutEnd();
  }
  async function tutEnd() {
    const T = tut; if (!T) return; T.busy = true;
    if (T.cur && T.cur.post) { try { await T.cur.post(); } catch (e) { /* не страшно */ } }
    tut = null; T.root.classList.add('out'); setTimeout(() => T.root.remove(), 400); popBack(tutBack); go('home'); haptic('success');
  }
  function runTutorial() {
    if (tut) return;
    const root = document.createElement('div'); root.id = 'tut'; root.innerHTML = '<div class="tut-hole none"></div><div class="tut-card"></div>'; document.body.appendChild(root);
    const T = tut = { root, hole: $('.tut-hole', root), card: $('.tut-card', root), steps: TUT_STEPS(), i: -1, tok: 0, el: null, res: null, allow: null, moving: true, busy: true, cur: null };
    T.card.addEventListener('click', (e) => { if (e.target.closest('.tut-next')) tutNext(); });
    pushBack(tutBack); closePlayer(); closeChart(); go('home');
    (function loop() {   // рамка следит за местом, пока оно двигается (прокрутка, анимации)
      if (tut !== T) return; requestAnimationFrame(loop);
      if (T.moving) return; if (T.res && (!T.el || !T.el.isConnected)) T.el = R(T.res); if (T.el) tutPlace(T.el.getBoundingClientRect());
    })();
    tutShow(0);
  }
  // пока идёт обучение, все настоящие нажатия и прокрутка заблокированы, кроме кнопки обучения и подсвеченного места
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'keydown', 'keyup', 'contextmenu'].forEach((ev) => document.addEventListener(ev, (e) => {
    if (!tut || !e.isTrusted) return; const t = e.target;
    if (t.closest && t.closest('.tut-card')) return;
    if (tut.allow && tut.allow.contains(t)) { if (e.type === 'click' && !tut.busy) { tut.allow = null; setTimeout(tutNext, 260); } return; }
    e.stopPropagation(); e.preventDefault();
  }, { capture: true, passive: false }));
  ['wheel', 'touchmove'].forEach((ev) => document.addEventListener(ev, (e) => { if (tut && e.isTrusted) e.preventDefault(); }, { capture: true, passive: false }));

  /* ---------- Апгрейды (древо навыков) ---------- */
  const PK_ICON = { junk: '🗑', meteor: '☄️', new: '✨', pricebonus: '💰', updcost: '🔧', gsell: '🌍', farm_income: '🏭', pc_break: '🖥', cd_tel: '📱', cd_pc: '💻', cd_cube: '🎲', farm_wear: '⏳', repair_time: '🛠', ransom: '🥷', event_cut: '🛡', boost: '⚡' };
  const PK_TREES = [   /* запасные данные для тестового режима: то же, что SKILL_TREES в config.py бота */
    ['loot', '🎯 Лут', [['junk', 'Хлам', 'Шанс на хлам ниже на', [1, 3, 4, 6], '{}%'], ['meteor', 'Метеорит', 'Шанс на метеорит при получении карточки выше на', [5, 10, 15, 20], '{}%', 1], ['new', 'Статус «Новый»', 'Шанс на статус «Новый» выше на', [5, 10, 15, 20], '{}%'],
      ['pricebonus', 'Бонус к цене', 'Бонус к цене', [[3, 5], [5, 10], [10, 20], [15, 25]], '+{}% с шансом {}%'], ['updcost', 'Цена апдейта', 'Цена апдейта ниже на', [10, 15, 20], '{}%'], ['gsell', 'Глобал продажа', 'Глобал продажа: сразу категорий', [2, 3], '{}'],
      ['farm_income', 'Доход фермы', 'Телефоны на ферме приносят больше дохода на', [5, 10, 15, 20], '{}%'], ['pc_break', 'Поломки ПК', 'Шанс на поломки ПК ниже на', [5, 10, 15, 20], '{}%']]],
    ['time', '⏱ Время', [['cd_tel', 'КД «тел»', 'КД на «тел» ниже на', [30, 60, 90], '{} мин.'], ['cd_pc', 'КД «пк»', 'КД на «пк» ниже на', [1, 2, 3], '{} ч.'], ['cd_cube', 'КД «бросок»', 'КД на «бросок» ниже на', [6, 12, 24], '{} ч.'],
      ['farm_wear', 'Износ фермы', 'Время потери прочности телефона на ферме ниже на', [10, 20, 30], '{} мин.'], ['repair_time', 'Время ремонта', 'Время ожидания починки телефона меньше на', [15, 25, 40, 50], '{}%']]],
    ['control', '🎛 Контроль', [['ransom', 'Выкуп', 'Шанс на выкуп на ферме выше на', [10, 20, 30, 50], '{}%'], ['event_cut', 'Ивенты фермы', 'Шанс ивента на ферме ниже на', [10, 15, 20, 25], '{}%'], ['boost', 'Буст фермы', 'Шанс буста телефона на ферме выше на', [0, 5, 5, 15], '{}%']]],
  ];
  const pkLabel = (p, i) => { const v = p[3][i - 1], a = Array.isArray(v) ? v : [v]; let k = 0; return p[4].replace(/\{\}/g, () => a[k++]); };
  function pkPayload() {
    const lv = demo.perks || {};
    return { ok: true, points: demo.points, cost: 1, point_name: '🌐 Поинт', trees: PK_TREES.map((t) => ({ key: t[0], title: t[1], perks: t[2].map((p) => {
      const mx = p[3].length; return { key: p[0], title: p[2], short: p[1], footnote: !!p[5], level: Math.min(lv[p[0]] || 0, mx), max: mx, levels: p[3].map((_, i) => pkLabel(p, i + 1)) }; }) })) };
  }
  function pkDemoUpgrade(key) {
    const p = PK_TREES.flatMap((t) => t[2]).find((x) => x[0] === key); if (!p) return { ok: false, error: 'demo' };
    demo.perks = demo.perks || {}; const lv = demo.perks[key] || 0, r = pkPayload();
    if (lv >= p[3].length) { r.error = 'max'; r.upgraded = false; return r; }
    if (demo.points < 1) { r.error = 'points'; r.upgraded = false; return r; }
    demo.points -= 1; demo.perks[key] = lv + 1; store.set('pr_demo', demo); const o = pkPayload(); o.upgraded = true; return o;
  }
  const pkShort = (s) => String(s).replace(' с шансом ', ' / ');
  function buildUpgrades(root) {
    root.innerHTML = '<div class="ug">' +
      '<h1 class="ug-h">АПГРЕЙДЫ</h1><p class="sub">Древо навыков: каждый уровень любого перка стоит 1 поинт.</p>' +
      '<div class="ug-pts card"><div class="ug-orb"><svg viewBox="0 0 64 64"><circle class="ug-r0" cx="32" cy="32" r="27"/><circle class="ug-r1" cx="32" cy="32" r="27"/></svg><span class="ug-pn">0</span></div>' +
      '<div class="ug-pi"><b>Поинты</b><span class="ug-ps">Загрузка…</span><div class="ug-bar"><i></i></div></div></div>' +
      '<div class="seg tops ug-seg"><span class="pill"></span></div><div class="ug-sum"></div><div class="ug-tree"></div><p class="ug-foot"></p></div>';
    const seg = $('.ug-seg', root), pill = $('.pill', seg), tree = $('.ug-tree', root), sum = $('.ug-sum', root), foot = $('.ug-foot', root), pn = $('.ug-pn', root);
    let D = null, key = 'loot', busy = false, shownPts = null, prevKey = null;
    const R = 27, C = 2 * Math.PI * R;
    const tr = () => D.trees.find((t) => t.key === key) || D.trees[0];
    const idxOf = () => D.trees.findIndex((t) => t.key === key);
    function movePill(anim) {
      const b = $('button.on', seg); if (!b) return; pill.classList.toggle('a', !!anim && !REDUCED);
      pill.style.width = b.offsetWidth + 'px'; pill.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    }
    function countTo(el, to) {
      const from = shownPts == null ? to : shownPts; shownPts = to;
      if (REDUCED || from === to) { el.textContent = to; return; }
      const t0 = performance.now(), d = 520; (function f(t) { const k = Math.min(1, (t - t0) / d); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0);
    }
    function head() {
      const all = D.trees.flatMap((t) => t.perks), done = all.reduce((s, p) => s + p.level, 0), tot = all.reduce((s, p) => s + p.max, 0);
      countTo(pn, D.points);
      $('.ug-ps', root).textContent = D.points > 0 ? 'Можно улучшить: ' + D.points + ' ' + (D.points === 1 ? 'уровень' : D.points < 5 ? 'уровня' : 'уровней') : 'Поинты закончились — берите новые за уровни';
      $('.ug-r1', root).style.strokeDasharray = C; $('.ug-r1', root).style.strokeDashoffset = C * (1 - (tot ? done / tot : 0));
      $('.ug-bar i', root).style.width = (tot ? done / tot * 100 : 0) + '%';
      $('.ug-pts', root).classList.toggle('has', D.points > 0);
      $$('button', seg).forEach((b) => { const t = D.trees.find((x) => x.key === b.dataset.k), d = t.perks.reduce((s, p) => s + p.level, 0), m = t.perks.reduce((s, p) => s + p.max, 0); $('small', b).textContent = d + '/' + m; });
    }
    function perkHTML(p, i) {
      const lv = p.level, mx = p.max, maxed = lv >= mx, can = !maxed && D.points >= D.cost;
      const steps = p.levels.map((l, j) => '<i class="st' + (j < lv ? ' on' : j === lv ? ' nx' : '') + '"><u></u><em>' + esc(pkShort(l)) + '</em></i>').join('');
      const btn = maxed ? '<button type="button" class="pk-b mx" disabled>МАКСИМУМ</button>'
        : '<button type="button" class="pk-b' + (can ? '' : ' no') + '">' + (can ? 'Улучшить · ' + D.cost + ' 🌐' : 'Нужен ' + D.cost + ' 🌐') + '</button>';
      const now = lv ? esc(pkShort(p.levels[lv - 1])) : '—', nxt = maxed ? '' : ' <span class="ar">→</span> <b>' + esc(pkShort(p.levels[lv])) + '</b>';
      return '<div class="pk' + (lv ? ' own' : '') + (maxed ? ' max' : '') + '" data-key="' + p.key + '" style="--i:' + i + '"><span class="pk-node"></span><div class="pk-card">' +
        '<div class="pk-top"><span class="pk-ic">' + (PK_ICON[p.key] || '◆') + '</span><div class="pk-tt"><b>' + esc(p.title) + (p.footnote ? ' *' : '') + '</b><small>Уровень ' + lv + ' из ' + mx + '</small></div><span class="pk-lv">' + lv + '<small>/' + mx + '</small></span></div>' +
        '<div class="pk-steps" style="--n:' + mx + '">' + steps + '</div>' +
        '<div class="pk-act"><div class="pk-now"><small>Сейчас</small><span>' + now + nxt + '</span></div>' + btn + '</div></div></div>';
    }
    function render(dir) {
      const t = tr(), done = t.perks.reduce((s, p) => s + p.level, 0), m = t.perks.reduce((s, p) => s + p.max, 0);
      sum.innerHTML = '<span>' + esc(t.title.replace(/^\S+\s/, '')) + ' · ' + t.perks.length + ' ' + (t.perks.length < 5 ? 'перка' : 'перков') + '</span><b>' + done + ' / ' + m + '</b>';
      tree.style.setProperty('--dx', (dir || 1) * 26 + 'px'); tree.className = 'ug-tree'; void tree.offsetWidth; tree.className = 'ug-tree in';
      tree.innerHTML = t.perks.map(perkHTML).join('');
      foot.textContent = t.perks.some((p) => p.footnote) ? '* Перк не даёт метеорит за комплектующие из «пк».' : '';
      $$('button', seg).forEach((b) => b.classList.toggle('on', b.dataset.k === key)); movePill(prevKey !== null);
    }
    function burst(node, maxed) {
      if (REDUCED) return; const fx = document.createElement('div'); fx.className = 'pk-fx' + (maxed ? ' big' : ''); let h = '<b></b>';
      for (let i = 0; i < (maxed ? 18 : 10); i++) h += '<s style="--a:' + (i * (360 / (maxed ? 18 : 10)) + Math.random() * 14) + 'deg;--d:' + (34 + Math.random() * 30) + 'px"></s>';
      fx.innerHTML = h; node.appendChild(fx); fx.addEventListener('animationend', () => fx.remove()); setTimeout(() => fx.remove(), 1400);
    }
    async function upgrade(el) {
      if (busy) return; const k = el.dataset.key, p = tr().perks.find((x) => x.key === k); if (!p || p.level >= p.max) return;
      if (D.points < D.cost) { haptic('error'); toast('Не хватает поинтов 🌐', 'bad'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); return; }
      busy = true; el.classList.add('wait'); const r = await api('/api/perks/upgrade', { method: 'POST', body: { key: k } }); busy = false;
      if (!r || !r.ok) { el.classList.remove('wait'); haptic('error'); toast('Не получилось улучшить, попробуй ещё раз', 'bad'); return; }
      D = r; head(); refreshMe();
      const np = r.trees.flatMap((t) => t.perks).find((x) => x.key === k);
      if (!r.upgraded) { el.classList.remove('wait'); haptic('error'); toast(r.error === 'max' ? 'Перк уже на максимуме' : 'Не хватает поинтов 🌐', 'bad'); render(0); return; }
      haptic('success'); const fresh = document.createElement('div'); fresh.innerHTML = perkHTML(np, +el.style.getPropertyValue('--i') || 0);
      const nw = fresh.firstChild; nw.classList.add('up'); nw.style.animation = 'none'; el.replaceWith(nw); void nw.offsetWidth; nw.style.animation = '';
      burst($('.pk-node', nw), np.level >= np.max); toast(np.short + ': ' + pkShort(np.levels[np.level - 1]));
      /* остальные кнопки обновляем (поинтов могло не остаться) */
      $$('.pk', tree).forEach((q) => { if (q === nw) return; const pp = tr().perks.find((x) => x.key === q.dataset.key), b = $('.pk-b', q); if (pp && b && pp.level < pp.max) { const can = D.points >= D.cost; b.classList.toggle('no', !can); b.textContent = can ? 'Улучшить · ' + D.cost + ' 🌐' : 'Нужен ' + D.cost + ' 🌐'; } });
    }
    tree.addEventListener('click', (e) => { const b = e.target.closest('.pk-b'); if (!b || b.disabled) return; upgrade(b.closest('.pk')); });
    seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.dataset.k === key || !D) return; prevKey = key; const dir = Math.sign(D.trees.findIndex((t) => t.key === b.dataset.k) - idxOf()) || 1; key = b.dataset.k; haptic('light'); render(dir); });
    async function load() {
      const d = await api('/api/perks');
      if (!d || !d.ok || !d.trees) { if (!D) { tree.innerHTML = '<p class="ug-err">Не удалось загрузить апгрейды. Открой приложение через бота и попробуй ещё раз.</p>'; } return; }
      const first = !D; D = d;
      if (first) { seg.insertAdjacentHTML('beforeend', D.trees.map((t) => '<button type="button" data-k="' + t.key + '">' + esc(t.title) + '<small></small></button>').join('')); if (!D.trees.some((t) => t.key === key)) key = D.trees[0].key; }
      head(); render(1); prevKey = key;
    }
    return { onShow: () => { if (D) { load(); } else load(); movePill(false); } };
  }

  /* ---------- навигация ---------- */
  const TABS = [{ id: 'home', t: 'Главная', b: buildHome }, { id: 'roll', t: 'Рулетка', b: buildRoll }, { id: 'top', t: 'Топ', b: buildTop }, { id: 'profile', t: 'Профиль', b: buildProfile }, { id: 'upgrades', t: 'Апгрейды', b: buildUpgrades }, { id: 'settings', t: 'Настройки', b: buildSettings }];
  function go(id) {
    if (!TABS.some((t) => t.id === id)) id = 'home';
    closePlayer(); closeChart(); S.tab = id;
    $$('.page').forEach((p) => p.classList.toggle('on', p.id === 'page-' + id));
    $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
    store.set('pr_tab', id); haptic('light');
    Object.keys(S.tabs).forEach((k) => { if (k !== id && S.tabs[k].onHide) S.tabs[k].onHide(); });
    const t = S.tabs[id]; if (t && t.onShow) t.onShow(); tick();
  }
  function init() {
    tgInit(); applyCfg();
    TABS.forEach((t) => {
      const b = document.createElement('button'); b.dataset.tab = t.id; b.textContent = t.t; b.addEventListener('click', () => go(t.id)); $('#nav').appendChild(b);
      S.tabs[t.id] = t.b($('#page-' + t.id)) || {};
    });
    go(store.get('pr_tab') || 'home'); refreshMe(); applyCfg(); if (!CFG.done) showWelcome();
  }
  /* эффект касания: белый круг расходится и гаснет */
  document.addEventListener('pointerdown', (e) => {
    if (CFG.anim === 'off') return;
    const r = document.createElement('div'); r.className = 'ripple'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
    document.body.appendChild(r); r.addEventListener('animationend', () => r.remove()); setTimeout(() => r.remove(), 1400);   // запасное удаление кружка
  });
  init();
  window.PhoneRay = { go, S, TABS };
})();
