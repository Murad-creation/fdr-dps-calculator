// PC layout for the OFFLINE SINGLE-FILE HTML ONLY. www/ (mobile / APK / IPA) is not touched: scripts/bundle.mjs adds
// this module and a tiny hook into the bundled copy of app.js. On a window >= 1000px wide the app shows one page:
//   [ inputs ] [ result ] [ details table ]     (two columns when the window is 1000-1279px)
// Settings and Profile open as a popup. On a narrower window the normal mobile layout is used.
// All calculation / rendering helpers come from app.js through `I`, so results are identical to the mobile app.

const ORDER = ['dps', 'fdr', 'tbsd', 'loan'];
const MIN_W = 1000, HW = 14, PAD = 22;                    // desktop breakpoint, drag-handle width, grid side padding
const MIN_IN = 300, MIN_RES = 280, MIN_DET = 320, MIN_RIGHT = 420; // narrowest allowed column widths
const MIN_RH = 120, MIN_DETH = 160;                                // 2-screen mode: smallest result / details heights
const KEY = 'pbdc.dk.cols.v1';

export function create(I) {
  const { app, PRODUCTS, t, esc, ICONS } = I;
  const $ = (s, r = document) => r.querySelector(s);
  let detTab = 'sched', obs = null, raf = 0, wasActive = null, keyBound = false;
  const isActive = () => window.innerWidth >= MIN_W;
  // Layout preferences, kept in localStorage until changed: number of screens (2 or 3), column widths and the result-pane height
  // (2-screen mode). Every splitter moves the boundary between its two neighbours, so each screen can be made bigger or smaller;
  // double-click a splitter to reset the sizes.
  const DEF = { screens: 3, w1: 420, w2: 360, rh: 420 };
  let pref = { ...DEF };
  try {
    const o = JSON.parse(localStorage.getItem(KEY));
    if (o) pref = { screens: o.screens === 2 ? 2 : 3, w1: o.w1 >= MIN_IN ? o.w1 : DEF.w1, w2: o.w2 >= MIN_RES ? o.w2 : DEF.w2, rh: o.rh >= 120 ? o.rh : DEF.rh };
  } catch (e) { /* ignore */ }
  const savePref = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (e) { /* ignore */ } };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const TXT = {
    en: { layout: 'Screen layout', screens: 'Number of screens', s2: '2 screens', s3: '3 screens', reset: 'Reset screen sizes',
      note: '3 screens: inputs | result | details. 2 screens: inputs | result above details. Drag the bars between screens to resize them.' },
    bn: { layout: 'স্ক্রিন বিন্যাস', screens: 'স্ক্রিনের সংখ্যা', s2: '২টি স্ক্রিন', s3: '৩টি স্ক্রিন', reset: 'স্ক্রিনের মাপ রিসেট করুন',
      note: '৩ স্ক্রিন: ইনপুট | ফলাফল | বিবরণ। ২ স্ক্রিন: ইনপুট | ওপরে ফলাফল, নিচে বিবরণ। স্ক্রিনের মাঝের দাগ টেনে মাপ বদলান।' },
  };
  const layoutCard = () => {
    const x = TXT[I.L()] || TXT.en;
    return `<section class="card dk-lay"><h3>${esc(x.layout)}</h3><p class="note">${esc(x.note)}</p>
      <span class="lbl">${esc(x.screens)}</span>
      <div class="seg" role="group"><button type="button" data-dkscreens="2" class="${pref.screens === 2 ? 'on' : ''}">${esc(x.s2)}</button><button type="button" data-dkscreens="3" class="${pref.screens === 3 ? 'on' : ''}">${esc(x.s3)}</button></div>
      <button type="button" class="btn ghost" data-dkreset="1">${esc(x.reset)}</button></section>`;
  };
  // Apply the preferred sizes, shrunk if the window is too small for them.
  function applyCols() {
    const g = $('.dk-grid');
    if (!g) return;
    const three = pref.screens === 3;
    const inner = g.clientWidth - 2 * PAD;
    let w1 = pref.w1, w2 = pref.w2, rh = pref.rh;
    if (three) {
      w2 = clamp(w2, MIN_RES, Math.max(MIN_RES, inner - 2 * HW - MIN_DET - MIN_IN));
      w1 = clamp(w1, MIN_IN, Math.max(MIN_IN, inner - 2 * HW - MIN_DET - w2));
    } else {
      w1 = clamp(w1, MIN_IN, Math.max(MIN_IN, inner - HW - MIN_RIGHT));
      const right = $('.dk-right', g);
      rh = clamp(rh, MIN_RH, Math.max(MIN_RH, (right ? right.clientHeight : 700) - HW - MIN_DETH));
    }
    g.classList.toggle('s3', three); g.classList.toggle('s2', !three);
    g.style.setProperty('--w1', `${w1}px`);
    g.style.setProperty('--w2', `${w2}px`);
    g.style.setProperty('--rh', `${rh}px`);
    return { g, w1, w2, rh, three, inner };
  }
  function startDrag(e, which) {
    const st = applyCols();
    if (!st) return;
    e.preventDefault();
    const h = e.target;
    h.setPointerCapture?.(e.pointerId);
    h.classList.add('drag'); document.body.classList.add('dk-dragging', which === 2 && !st.three ? 'dk-row' : 'dk-col');
    const box = st.g.getBoundingClientRect();
    const left = box.left + PAD;
    const rightEl = $('.dk-right', st.g);
    const top = rightEl ? rightEl.getBoundingClientRect().top : 0;
    const move = (ev) => {
      if (which === 1) {
        if (st.three) { // the boundary moves: input screen <-> result screen, the details screen keeps its size
          const total = st.w1 + st.w2;
          pref.w1 = clamp(Math.round(ev.clientX - left - HW / 2), MIN_IN, total - MIN_RES);
          pref.w2 = total - pref.w1;
        } else pref.w1 = Math.round(ev.clientX - left - HW / 2);
      } else if (st.three) { // result screen <-> details screen
        pref.w2 = clamp(Math.round(ev.clientX - left - st.w1 - HW - HW / 2), MIN_RES, st.inner - 2 * HW - st.w1 - MIN_DET);
      } else pref.rh = Math.round(ev.clientY - top - HW / 2); // 2 screens: result above details
      applyCols();
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      h.classList.remove('drag'); document.body.classList.remove('dk-dragging', 'dk-row', 'dk-col');
      const f = applyCols(); if (f) { pref.w1 = f.w1; pref.w2 = f.w2; pref.rh = f.rh; } savePref();
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }

  function detailsHtml(p) {
    const P = PRODUCTS[p], v = I.ensure(p);
    if (!String(v.ratePercent ?? '').trim()) return `<div class="card info">${t('rateEnter')}</div>`;
    const r = I.compute(p);
    if (r.errors.length) return I.errorsHtml(r.errors);
    const tabs = [['sched', P.monthlyTab], ['yearly', 'tabYearly'], ...(p === 'loan' ? [] : [['tax', 'tabTax']]), ['summary', 'tabSummary']];
    if (!tabs.some(([k]) => k === detTab)) detTab = 'sched';
    let body;
    if (detTab === 'sched') body = `<section class="card">${I.table(P.monthlyCols(I.F, r), r[P.tableKey])}</section>`;
    else if (detTab === 'yearly') body = `<section class="card">${I.table(p === 'loan' ? I.loanYearCols() : I.yearCols(), r.years)}</section>`;
    else if (detTab === 'tax') body = I.taxTab(p, r);
    else body = I.summaryTab(p, r);
    return `<div class="tabs dk-dtabs">${tabs.map(([k, lk]) => `<a href="javascript:void(0)" data-dtab="${k}" class="${detTab === k ? 'on' : ''}">${esc(t(lk))}</a>`).join('')}</div>
      <div class="dk-detbody">${body}</div>
      <div class="dk-actions"><button class="btn" id="pdf" type="button">${t('savePdf')}</button><button class="btn ghost" id="csv" type="button">${t('saveCsv')}</button>${I.isNative() ? '' : `<button class="btn ghost" id="print" type="button">${t('printBtn')}</button>`}</div>`;
  }

  function paintDetails(p) {
    const box = $('#dkdet');
    if (!box) return;
    const keep = $('.dk-detbody', box);
    const top = keep ? keep.scrollTop : 0, left = keep ? keep.scrollLeft : 0;
    box.innerHTML = detailsHtml(p);
    const nb = $('.dk-detbody', box);
    if (nb) { nb.scrollTop = top; nb.scrollLeft = left; }
  }

  function popupHtml(page, a) {
    const inner = page === 'profile' ? I.viewProfile() : I.viewSettings(a);
    return `<div class="dk-modal" data-dkclose="1"><div class="dk-mbox" role="dialog"><button type="button" class="dk-x" data-dkclose="1" aria-label="Close">×</button>${inner}</div></div>`;
  }

  function handle(page, a) {
    if (!isActive()) { app.classList.remove('desk'); wasActive = false; return false; }
    wasActive = true;
    const popup = page === 'settings' || page === 'profile';
    const p = PRODUCTS[page] ? page : (page === 'details' && PRODUCTS[a]) ? a : (I.getLast() || 'dps');
    if (!popup && location.hash !== `#/${p}`) history.replaceState(null, '', `#/${p}`);

    const prev = { box: $('.dk-mbox'), inn: $('.dk-in'), right: $('.dk-right') };
    const sc = { box: prev.box?.scrollTop || 0, inn: prev.inn?.scrollTop || 0, right: prev.right?.scrollTop || 0 };
    const prof = I.getProfile();
    const photo = prof.photo ? `<img src="${prof.photo}" alt="">` : ICONS.user;
    app.classList.remove('is-home');
    app.classList.add('desk');
    app.innerHTML = `<div class="dk-shell">
      <header class="dk-bar">
        <img class="dk-logo" src="img/logo-full.png" alt="Pubali Bank PLC">
        <nav class="dk-tabs">${ORDER.map((k) => `<a href="#/${k}" class="${k === p ? 'on' : ''}" title="${esc(t(PRODUCTS[k].full))}">${esc(t(PRODUCTS[k].title))}</a>`).join('')}</nav>
        <div class="dk-tools">
          <button type="button" class="dk-lang" data-dklang="1" title="EN / বাংলা">${I.L() === 'en' ? 'বাংলা' : 'English'}</button>
          <a href="#/profile" class="dk-user" title="${t('profile')}"><span class="dk-av">${photo}</span><span>${prof.name.trim() ? esc(prof.name) : t('profile')}</span></a>
          <a href="#/settings" class="dk-set">${ICONS.gear}<span>${t('settings')}</span></a>
        </div>
      </header>
      <div class="dk-grid ${pref.screens === 3 ? 's3' : 's2'}">
        <section class="dk-in"><div class="dk-ttl"><h2>${esc(t(PRODUCTS[p].title))} <small>${esc(t(PRODUCTS[p].full))}</small></h2></div>
          <div class="card"><div id="fields">${I.fieldsHtml(p)}</div></div></section>
        <div class="dk-h" data-h="1" title="Drag to resize · double-click to reset"></div>
        <div class="dk-right">
          <section class="dk-res"><div id="result"></div></section>
          <div class="dk-h dk-h2" data-h="2" title="Drag to resize · double-click to reset"></div>
          <section class="dk-det" id="dkdet"></section>
        </div>
      </div>
      <div class="sticky hide" id="sticky"></div>
      <p class="dk-foot">${t('unofficialShort')} · ${t('version')} ${I.version}</p>
      ${popup ? popupHtml(page, a) : ''}
    </div>`;

    applyCols();
    I.bindCalc(p); // renders #result; the observer below keeps the details column in step with it
    obs?.disconnect();
    obs = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintDetails(p); }); });
    obs.observe($('#result'), { childList: true });
    paintDetails(p);

    if (popup) {
      if (page === 'profile') I.bindProfile(); else I.bindSettings();
      if (page === 'settings' && !a) $('.dk-mbox .card.menu')?.insertAdjacentHTML('beforebegin', layoutCard());
    }
    const nb = $('.dk-mbox'); if (nb) nb.scrollTop = sc.box;
    const ni = $('.dk-in'); if (ni) ni.scrollTop = sc.inn;
    const nr = $('.dk-right'); if (nr) nr.scrollTop = sc.right;

    const det = $('#dkdet');
    det.onclick = (e) => {
      const tab = e.target.closest('[data-dtab]');
      if (tab) { detTab = tab.dataset.dtab; paintDetails(p); return; }
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'pdf') I.doPdf(p, b); else if (b.id === 'csv') I.doCsv(p, b); else if (b.id === 'print') I.doPrint(p);
    };
    app.onpointerdown = (e) => { const h = e.target.closest?.('[data-h]'); if (h && e.button === 0) startDrag({ target: h, pointerId: e.pointerId, preventDefault: () => e.preventDefault() }, Number(h.dataset.h)); };
    app.ondblclick = (e) => { if (e.target.closest?.('[data-h]')) { pref = { ...DEF, screens: pref.screens }; savePref(); applyCols(); } };
    app.onclick = (e) => {
      const sc = e.target.closest('[data-dkscreens]');
      if (sc) { pref.screens = Number(sc.dataset.dkscreens); savePref(); I.render(); return; }
      if (e.target.closest('[data-dkreset]')) { pref = { ...DEF, screens: pref.screens }; savePref(); I.render(); return; }
      if (e.target.closest('[data-dklang]')) { I.setLang(I.L() === 'en' ? 'bn' : 'en'); I.render(); return; }
      const c = e.target.closest('[data-dkclose]');
      if (c && (c.classList.contains('dk-x') || e.target === c)) location.hash = `#/${p}`;
    };
    return true;
  }

  if (!keyBound) {
    keyBound = true;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && app.classList.contains('desk') && /^#\/(settings|profile)/.test(location.hash)) location.hash = `#/${I.getLast() || 'dps'}`;
    });
    let timer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (isActive() !== wasActive) I.render(); else applyCols(); }, 120); // only when crossing the 1000px breakpoint
    });
  }
  return { handle };
}
