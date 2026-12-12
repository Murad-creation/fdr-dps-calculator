import { loadConfig, saveConfig, resetConfig } from './config.js';
import { calculate } from './engine/index.js';
import { PRODUCTS } from './products.js';
import { t, getLang, setLang } from './i18n.js';
import { fmtMoney, fmtDate, fmtInt, localizeDigits, esc } from './format.js';
import { APP_VERSION } from './version.js';
import { makePdf, saveFile, isNative, plug } from './export.js';

const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
let cfg = loadConfig();
const VKEY = 'pbdc.vals.v1';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { /* ignore */ } };
let vals = load(VKEY, {});
let last = (() => { try { return localStorage.getItem('pbdc.last') || ''; } catch (e) { return ''; } })();
if (!PRODUCTS[last]) last = '';

/* profile + theme (kept on this device only) */
const PKEY = 'pbdc.profile.v1';
let profile = { name: '', designation: '', branch: '', photo: '', ...load(PKEY, {}) };
const THEMES = ['green', 'blue', 'purple', 'dark'];
const THEME_COLORS = { green: '#0d7a33', blue: '#12388a', purple: '#43228a', dark: '#0e1814' };
let theme = (() => { try { return localStorage.getItem('pbdc.theme') || 'green'; } catch (e) { return 'green'; } })();
if (!THEMES.includes(theme)) theme = 'green';
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', THEME_COLORS[theme]);
}

const L = () => getLang();
const M = (v, sym = true) => fmtMoney(v, L(), { symbol: sym });
const F = { m: (v) => M(v, false), d: (iso) => fmtDate(iso, L()), n: (n) => fmtInt(n, L()) };
const ensure = (p) => {
  if (!vals[p]) vals[p] = {};
  const d = PRODUCTS[p].defaults(cfg);
  for (const k of Object.keys(d)) if (vals[p][k] === undefined) vals[p][k] = d[k]; // mutate in place so bound references stay valid
  const v = vals[p];
  if (v.rateEdited === undefined) v.rateEdited = String(v.ratePercent ?? '').trim() !== ''; // rate typed in an older version
  if (!v.rateEdited) { // not typed by the user: follow the default rate from Settings
    const dr = cfg.defaultRates || {};
    const x = p === 'dps' ? dr.dps?.[v.tenureYears] : p === 'fdr' ? dr.fdr?.[v.tenureMonths] : dr[p];
    v.ratePercent = x === undefined || x === null ? '' : String(x);
  }
  return v;
};
const compute = (p) => calculate(p, PRODUCTS[p].engineInput(ensure(p)), cfg);

/* ---------------- icons ---------------- */
const ICONS = {
  dps: `<svg viewBox="0 0 64 64"><ellipse cx="30" cy="40" rx="19" ry="17" style="fill:var(--g)"/><rect x="24" y="14" width="12" height="9" rx="3" style="fill:var(--gd)"/><circle cx="46" cy="30" r="11" style="fill:var(--or)"/><text x="46" y="35" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">৳</text></svg>`,
  fdr: `<svg viewBox="0 0 64 64"><rect x="10" y="8" width="38" height="48" rx="6" style="fill:var(--g)"/><rect x="17" y="18" width="22" height="3.5" rx="1.7" fill="#d8f3e2"/><rect x="17" y="27" width="22" height="3.5" rx="1.7" fill="#d8f3e2"/><rect x="17" y="36" width="14" height="3.5" rx="1.7" fill="#d8f3e2"/><circle cx="46" cy="44" r="12" style="fill:var(--or)"/><text x="46" y="50" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">%</text></svg>`,
  tbsd: `<svg viewBox="0 0 64 64"><rect x="8" y="12" width="40" height="40" rx="6" style="fill:var(--g)"/><rect x="8" y="12" width="40" height="11" rx="5" style="fill:var(--gd)"/><rect x="16" y="30" width="8" height="6" rx="1.5" fill="#d8f3e2"/><rect x="28" y="30" width="8" height="6" rx="1.5" fill="#d8f3e2"/><rect x="16" y="40" width="8" height="6" rx="1.5" fill="#d8f3e2"/><circle cx="46" cy="42" r="13" style="fill:var(--or)"/><text x="46" y="48" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">৳</text></svg>`,
  loan: `<svg viewBox="0 0 64 64"><rect x="6" y="26" width="34" height="26" rx="4" style="fill:var(--g)"/><path d="M6 30l17-16 17 16z" style="fill:var(--gd)"/><rect x="20" y="38" width="6" height="14" rx="1.5" fill="#d8f3e2"/><circle cx="46" cy="40" r="14" style="fill:var(--or)"/><text x="46" y="46" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">%</text></svg>`,
  details: `<svg viewBox="0 0 64 64"><rect x="12" y="8" width="40" height="48" rx="6" style="fill:var(--g)"/><rect x="20" y="20" width="24" height="4" rx="2" fill="#d8f3e2"/><rect x="20" y="30" width="24" height="4" rx="2" fill="#d8f3e2"/><rect x="20" y="40" width="14" height="4" rx="2" fill="#d8f3e2"/></svg>`,
  settings: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="18" fill="none" stroke="#9aa3ad" stroke-width="9" stroke-dasharray="7 7.07"/><circle cx="32" cy="32" r="14" fill="#9aa3ad"/><circle cx="32" cy="32" r="6" fill="#fff"/></svg>`,
  lang: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" style="fill:var(--g)"/><text x="24" y="38" text-anchor="middle" font-size="18" font-weight="700" fill="#fff">A</text><text x="42" y="42" text-anchor="middle" font-size="17" font-weight="700" fill="#fff">অ</text></svg>`,
  user: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" style="fill:var(--g50)"/><circle cx="32" cy="25" r="10" style="fill:var(--g)"/><path d="M12 54c3-12 13-17 20-17s17 5 20 17z" style="fill:var(--g)"/></svg>`,
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6zm8 1.5V8h4.5M9 13h8M9 17h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

/* ---------------- shared pieces ---------------- */
const nav = (active) => `<nav class="tabbar">
  <a href="#/" class="${active === 'home' ? 'on' : ''}">${ICONS.home}<span>${t('home')}</span></a>
  <a href="#/details/${last || 'dps'}" class="${active === 'details' ? 'on' : ''}">${ICONS.doc}<span>${t('details')}</span></a>
  <a href="#/settings" class="${active === 'settings' ? 'on' : ''}">${ICONS.gear}<span>${t('settings')}</span></a></nav>`;

const topBar = (title, back = '#/') => `<header class="bar"><a class="back" href="${back}" aria-label="${t('back')}">‹</a><h1>${esc(title)}</h1></header>`;
const estNote = () => `<p class="est">${t('estimateBanner')}</p>`;

function methodList(p, r) {
  const m = r.meta;
  const rows = [];
  if (p === 'loan') {
    rows.push([t('loanMethod'), t(m.method === 'flat' ? 'mFlat' : 'mReducing')]);
    return `<ul class="kv">${rows.map(([a, b]) => `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('')}</ul><p class="note">${t(m.method === 'flat' ? 'loanFlatNote' : 'loanReducingNote')}</p>`;
  }
  if (p === 'dps') {
    rows.push([t('mCompounding'), m.compoundingMonths > 0 ? t('mEveryN', { n: localizeDigits(m.compoundingMonths, L()) }) : t('mSimple')]);
  }
  if (p === 'fdr') {
    rows.push([t('method'), m.method === 'compound' ? `${t('compound')} (${t('mEveryN', { n: localizeDigits(m.compoundingMonths, L()) })})` : t('simple')]);
    if (m.renewalMethod) rows.push([t('renewalMethod'), t(`rm_${m.renewalMethod}`)]);
  }
  if (p === 'tbsd') rows.push([t('mTbsdMode'), t(`tm_${m.interestMode}`)]);
  const tt = p === 'fdr' ? (m.renewalMethod === 'principal_interest' ? 'tt_maturity' : 'tt_each_term') : `tt_${m.taxTiming}`;
  rows.push([t('mTaxTiming'), t(tt)]);
  rows.push([t('mExciseBasis'), t(`eb_${m.exciseBasis}`)]);
  return `<ul class="kv">${rows.map(([a, b]) => `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('')}</ul>`;
}

function table(cols, rows, foot) {
  return `<div class="tablewrap"><table><thead><tr>${cols.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(t(c.h))}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${c.f(r)}</td>`).join('')}</tr>`).join('')}</tbody>
  ${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
}
const yearCols = () => [
  { h: 'colYear', f: (y) => localizeDigits(y.year, L()) }, { h: 'colInstTotal', f: (y) => F.m(y.principal), num: 1 },
  { h: 'colAccInterest', f: (y) => F.m(y.interest), num: 1 }, { h: 'sourceTax', f: (y) => F.m(y.tax), num: 1 },
  { h: 'exciseDuty', f: (y) => F.m(y.excise), num: 1 }, { h: 'colNetAcc', f: (y) => F.m(y.netAccumulated), num: 1 },
];
const exciseCols = () => [
  { h: 'colYear', f: (e) => localizeDigits(e.year, L()) }, { h: 'colPeak', f: (e) => F.m(e.peakBalance), num: 1 }, { h: 'colDuty', f: (e) => F.m(e.duty), num: 1 },
];
const errorsHtml = (errs) => `<div class="card err"><ul>${errs.map((e) => `<li>${esc(t(`err_${e}`))}</li>`).join('')}</ul></div>`;

/* ---------------- Home ---------------- */
function viewHome() {
  const tile = (href, icon, label, sub, cls = '') => `<a href="${href}" class="tile ${cls}"><span class="ico">${ICONS[icon]}</span><span class="tt">${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</a>`;
  const hasName = profile.name.trim();
  const line = [profile.designation, profile.branch].map((x) => x.trim()).filter(Boolean).join(' · ');
  const title = hasName ? esc(profile.name) : t('profileSetup');
  const sub = hasName || line ? esc(line || t('profileEdit')) : t('profileSetupSub');
  const photo = profile.photo ? `<img src="${profile.photo}" alt="">` : ICONS.user;
  return `<div class="hero"><i class="orb o1"></i><i class="orb o2"></i><img class="brandlogo" src="img/logo-full.png" alt="Pubali Bank PLC"></div>
  <main class="home">
    <a class="welcome" href="#/profile"><div class="avatar">${photo}</div><div class="wtxt"><h2>${title}</h2><p>${sub}</p></div><span class="edit">✎</span></a>
    <div class="grid">
      ${tile('#/dps', 'dps', t('dps'), t('dpsFull'), 'dps')}${tile('#/fdr', 'fdr', t('fdr'), t('fdrFull'), 'fdr')}
      ${tile('#/tbsd', 'tbsd', t('tbsd'), t('tbsdFull'), 'tbsd')}${tile('#/loan', 'loan', t('loan'), t('loanFull'), 'loan')}${tile(`#/details/${last || 'dps'}`, 'details', t('lastResult'), '', 'alt wide')}
    </div></main>${nav('home')}`;
}

/* ---------------- Profile ---------------- */
function viewProfile() {
  const photo = profile.photo ? `<img src="${profile.photo}" alt="">` : ICONS.user;
  const field = (k, label) => `<label class="fld"><span class="lbl">${t(label)}</span><input data-pf="${k}" value="${esc(profile[k])}" autocomplete="off"></label>`;
  return `${topBar(t('profile'))}<main class="sheet pad">
  <section class="card prof"><div class="pphoto">${photo}</div>
    <div class="pbtns"><button class="btn" id="pchoose" type="button">${t(profile.photo ? 'pChange' : 'pChoose')}</button>${profile.photo ? `<button class="btn ghost danger" id="premove" type="button">${t('pRemove')}</button>` : ''}</div>
    <input type="file" id="pfile" accept="image/*" hidden></section>
  <section class="card">${field('name', 'pName')}${field('designation', 'pDesignation')}${field('branch', 'pBranch')}</section>
  <p class="note center" id="psaved"></p></main>${nav('')}`;
}
function shrinkPhoto(file) { // centre-crop to a 256px square JPEG so it stays small in storage
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = reject; img.src = url;
  });
}
function bindProfile() {
  const save = () => { store(PKEY, profile); const n = $('#psaved'); if (n) n.textContent = `✓ ${t('sSaved')}`; };
  app.querySelectorAll('[data-pf]').forEach((el) => el.addEventListener('input', () => { profile[el.dataset.pf] = el.value; save(); }));
  $('#pchoose').addEventListener('click', () => $('#pfile').click());
  $('#pfile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { profile.photo = await shrinkPhoto(f); save(); render(); } catch (err) { /* ignore unreadable image */ }
  });
  $('#premove')?.addEventListener('click', () => { profile.photo = ''; save(); render(); });
}

/* ---------------- Calculator ---------------- */
function optLabel(o) { return o.lk ? t(o.lk) : `${localizeDigits(o.num, L())} ${t(o.sk)}`; }
const loanYearCols = () => [
  { h: 'colYear', f: (y) => localizeDigits(y.year, L()) }, { h: 'colEmi', f: (y) => F.m(y.emi), num: 1 },
  { h: 'colInterestPart', f: (y) => F.m(y.interest), num: 1 }, { h: 'colPrincipalPart', f: (y) => F.m(y.principal), num: 1 },
  { h: 'colClosing', f: (y) => F.m(y.closing), num: 1 },
];
const loanEstNote = () => `<p class="est">${t('loanEstimate')}</p>`;
function loanCard(r) {
  const s = r.summary;
  const total = s.totalPayable || 1;
  const pw = ((s.principal / total) * 100).toFixed(2), iw = (100 - pw).toFixed(2);
  const row = (k, v, cls = '') => `<div class="row ${cls}"><span>${t(k)}</span><b>${v}</b></div>`;
  const up = s.upfront > 0
    ? `<div class="less">${t('upfrontCharges')}</div>${row('processingFee', M(s.processingFee))}${row('otherUpfrontShort', M(s.otherFees))}${row('netReceived', M(s.netDisbursed), 'gross')}` : '';
  return `<section class="card result">
    <div class="take"><span>${t('monthlyEmi')}</span><strong>${M(s.emi)}</strong>
      <div class="chips"><em>${localizeDigits(s.tenureMonths, L())} ${t('months')}</em><em>${localizeDigits(s.ratePct, L())}% · ${t(s.method === 'flat' ? 'mFlat' : 'mReducing')}</em></div></div>
    <div class="split" role="img"><i class="sp" style="width:${pw}%"></i><i class="sd" style="width:${iw}%"></i></div>
    <div class="legend"><span><i class="sp"></i>${t('legLoanPrincipal')}</span><span><i class="sd"></i>${t('legLoanInterest')}</span></div>
    ${row('loanAmount', M(s.principal))}${row('totalInterest', M(s.totalInterest))}${row('totalPayable', M(s.totalPayable), 'gross')}
    ${up}
    ${row('firstEmi', F.d(s.firstEmiDate))}${row('lastEmi', F.d(s.lastEmiDate))}
    ${s.equivalentRatePct != null ? row('equivRate', `${localizeDigits(s.equivalentRatePct.toFixed(2), L())}%`) : ''}
    <a class="btn" href="#/details/loan">${t('viewDetails')}</a>${loanEstNote()}</section>`;
}
function loanSummaryTab(r) {
  const s = r.summary;
  const li = (k, v, cls = '') => `<li class="${cls}"><span>${t(k)}</span><b>${v}</b></li>`;
  return `<section class="card"><h3>${t('tabSummary')}</h3><ul class="kv">
    ${li('loanAmount', F.m(s.principal))}${li('monthlyEmi', M(s.emi), 'take')}${li('totalInterest', F.m(s.totalInterest))}
    ${li('totalPayable', F.m(s.totalPayable), 'strong')}${li('installments', F.n(s.tenureMonths))}
    ${s.lastEmi !== s.emi ? li('lastEmiAmt', F.m(s.lastEmi)) : ''}${li('firstEmi', F.d(s.firstEmiDate))}${li('lastEmi', F.d(s.lastEmiDate))}
    ${s.upfront > 0 ? `${li('processingFee', F.m(s.processingFee))}${li('otherUpfrontShort', F.m(s.otherFees))}${li('netReceived', F.m(s.netDisbursed), 'strong')}${li('totalCost', F.m(s.totalCost))}` : ''}
    ${s.equivalentRatePct != null ? li('equivRate', `${localizeDigits(s.equivalentRatePct.toFixed(2), L())}%`) : ''}</ul></section>
    <section class="card"><h3>${t('methodUsed')}</h3>${methodList('loan', r)}</section>`;
}

function fieldsHtml(p) {
  const v = ensure(p);
  return PRODUCTS[p].fields(cfg, v).map((f) => {
    const label = `<span class="lbl">${esc(t(f.label))}</span>`;
    const hintTxt = f.hint ? (f.hintArgs || []).reduce((txt, a, i) => txt.split(`{${i}}`).join(localizeDigits(a, L())), t(f.hint)) : '';
    const hint = f.hint ? `<small class="hint${f.hint.endsWith('Bad') ? ' bad' : ''}">${esc(hintTxt)}</small>` : '';
    if (f.type === 'seg') {
      return `<div class="fld">${label}<div class="seg" role="group">${f.options.map((o) => `<button type="button" class="${String(v[f.k]) === o.v && !(f.overriddenBy && String(v[f.overriddenBy] ?? '').trim()) ? 'on' : ''}" data-seg="${f.k}" data-v="${o.v}" ${f.overriddenBy ? `data-overby="${f.overriddenBy}"` : ''} ${f.toggleOff ? 'data-toggle="1"' : ''} ${o.disabled ? 'disabled' : ''}>${esc(optLabel(o))}</button>`).join('')}</div></div>`;
    }
    if (f.type === 'select') {
      return `<label class="fld">${label}<select data-k="${f.k}">${f.options.map((o) => `<option value="${o.v}" ${String(v[f.k]) === o.v ? 'selected' : ''}>${esc(optLabel(o))}</option>`).join('')}</select></label>`;
    }
    if (f.type === 'date') return `<label class="fld">${label}<input type="date" data-k="${f.k}" value="${esc(v[f.k])}"></label>`;
    const prefix = f.type === 'money' ? '<em>৳</em>' : f.type === 'percent' ? '<em>%</em>' : '';
    const ph = f.placeholderFrom ? esc(v[f.placeholderFrom]) : f.placeholder ? esc(t(f.placeholder)) : '';
    return `<label class="fld">${label}<div class="inp">${prefix}<input data-k="${f.k}" inputmode="${f.type === 'int' ? 'numeric' : 'decimal'}" autocomplete="off" value="${esc(v[f.k])}" placeholder="${ph}" ${f.disabled ? 'disabled' : ''}></div>${hint}</label>`;
  }).join('');
}

function splitBar(s) {
  const ded = Math.max(0, s.totalDeductions), kept = Math.max(0, s.takeHome);
  const pr = Math.min(s.principal, kept), intr = kept - pr, total = ded + kept || 1;
  const w = (x) => ((x / total) * 100).toFixed(2);
  return `<div class="split" role="img"><i class="sp" style="width:${w(pr)}%"></i><i class="si" style="width:${w(intr)}%"></i><i class="sd" style="width:${w(ded)}%"></i></div>
  <div class="legend"><span><i class="sp"></i>${t('legPrincipal')}</span><span><i class="si"></i>${t('legInterest')}</span><span><i class="sd"></i>${t('legDeduction')}</span></div>`;
}
function resultCard(p, r) {
  if (p === 'loan') return loanCard(r);
  const s = r.summary;
  const rows = [
    `<div class="row"><span>${t('sourceTax')} (${localizeDigits(s.taxRatePct, L())}%)</span><b>${M(s.sourceTax)}</b></div>`,
    `<div class="row"><span>${t('exciseDuty')}</span><b>${M(s.excise)}</b></div>`,
    `<div class="row"><span>${t('otherCharges')}</span><b>${M(s.otherCharges)}</b></div>`,
  ].join('');
  const extra = p === 'tbsd'
    ? `<div class="extra"><div class="row"><span>${t(s.compound ? 'netInterestCredited' : 'netInterestPaid')}</span><b>${M(s.netInterestPaid)}</b></div><div class="row"><span>${t(s.compound ? 'finalPayable' : 'finalPrincipal')}</span><b>${M(s.finalPrincipalPayable)}</b></div><p class="note">${t(s.compound ? 'tbsdNoteCompound' : 'tbsdNote')}</p></div>` : '';
  return `<section class="card result">
    <div class="take"><span>${t('takeHome')}</span><strong>${M(s.takeHome)}</strong>
      <div class="chips"><em>${t('maturityDate')}: ${F.d(s.maturityDate)}</em><em>${t('taxShort')} ${localizeDigits(s.taxRatePct, L())}%</em></div></div>
    ${splitBar(s)}
    <div class="row gross"><span>${t('grossAmount')}</span><b>${M(s.grossAmount)}</b></div>
    <div class="less">${t('less')}</div>${rows}
    <div class="row total"><span>${t('totalDeduction')}</span><b>${M(s.totalDeductions)}</b></div>${extra}
    <a class="btn" href="#/details/${p}">${t('viewDetails')}</a>${estNote()}</section>`;
}

function renderResult(p) {
  last = p; store('pbdc.last', p);
  const box = $('#result'), sticky = $('#sticky');
  if (!box) return;
  if (!String(ensure(p).ratePercent ?? '').trim()) { box.innerHTML = `<div class="card info">${t('rateEnter')}</div>`; sticky.classList.add('hide'); return; }
  const r = compute(p);
  if (r.errors.length) { box.innerHTML = errorsHtml(r.errors); sticky.classList.add('hide'); return; }
  box.innerHTML = resultCard(p, r);
  sticky.classList.remove('hide');
  sticky.innerHTML = `<div><small>${t(p === 'loan' ? 'monthlyEmi' : 'takeHome')}</small><b>${M(p === 'loan' ? r.summary.emi : r.summary.takeHome)}</b></div><a href="#/details/${p}">${t('details')} ›</a>`;
}

function viewCalc(p) {
  return `${topBar(`${t(PRODUCTS[p].title)} — ${t(PRODUCTS[p].full)}`)}
  <main class="sheet pad"><section class="card"><div id="fields">${fieldsHtml(p)}</div></section><div id="result"></div></main>
  <div class="sticky hide" id="sticky"></div>${nav('')}`;
}
function bindCalc(p) {
  const v = ensure(p);
  const fields = $('#fields');
  const sigOf = () => PRODUCTS[p].fields(cfg, v).map((f) => f.k).join('|');
  let sig = sigOf();
  const after = (k) => { PRODUCTS[p].onChange?.(k, v, cfg); store(VKEY, vals); fields.innerHTML = fieldsHtml(p); sig = sigOf(); renderResult(p); };
  fields.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k || e.target.tagName === 'SELECT') return;
    v[k] = e.target.value; if (k === 'ratePercent') v.rateEdited = true; store(VKEY, vals);
    const now = sigOf();
    if (now !== sig) { // the set of visible fields changed (e.g. renewal options): redraw but keep focus and caret
      sig = now;
      const pos = e.target.selectionStart;
      fields.innerHTML = fieldsHtml(p);
      const el = fields.querySelector(`[data-k="${k}"]`);
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) { /* date inputs */ } }
    }
    fields.querySelectorAll(`[data-overby="${k}"]`).forEach((b) => b.classList.toggle('on', !String(v[k]).trim() && String(v[b.dataset.seg]) === b.dataset.v));
    renderResult(p);
  });
  fields.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') { v[e.target.dataset.k] = e.target.value; after(e.target.dataset.k); } });
  fields.addEventListener('click', (e) => {
    const b = e.target.closest('[data-seg]');
    if (b && !b.disabled) {
      v[b.dataset.seg] = (b.dataset.toggle && String(v[b.dataset.seg]) === b.dataset.v) ? '' : b.dataset.v; // tapping the selected tab again clears it
      if (b.dataset.overby) v[b.dataset.overby] = '';
      after(b.dataset.seg);
    }
  });
  renderResult(p);
}

/* ---------------- Details ---------------- */
function summaryTab(p, r) {
  if (p === 'loan') return loanSummaryTab(r);
  const s = r.summary, P = PRODUCTS[p];
  const rows = P.summaryRows(s, F).map(([k, val, cls]) => `<li class="${cls || ''}"><span>${t(k)}</span><b>${val}</b></li>`).join('');
  return `<section class="card"><h3>${t('maturityDetail')}</h3><ul class="kv">${rows}
    <li class="neg"><span>− ${t('sourceTax')} (${localizeDigits(s.taxRatePct, L())}%)</span><b>${F.m(s.sourceTax)}</b></li>
    <li class="neg"><span>− ${t('exciseDuty')}</span><b>${F.m(s.excise)}</b></li>
    <li class="neg"><span>− ${t('otherCharges')}</span><b>${F.m(s.otherCharges)}</b></li>
    <li class="neg"><span>${t('totalDeduction')}</span><b>${F.m(s.totalDeductions)}</b></li>
    <li class="take"><span>${t('takeHome')}</span><b>${M(s.takeHome)}</b></li></ul></section>
    <section class="card"><h3>${t('methodUsed')}</h3>${methodList(p, r)}</section>`;
}
function taxTab(p, r) {
  const s = r.summary;
  const eTotal = r.exciseRows.reduce((a, e) => a + e.duty, 0);
  return `<section class="card"><h3>${t('taxDetail')}</h3><ul class="kv">
    <li><span>${t('grossInterest')}</span><b>${F.m(s.grossInterest)}</b></li>
    <li><span>${t('taxRateApplied')}</span><b>${localizeDigits(s.taxRatePct, L())}%</b></li>
    <li class="strong"><span>${t('sourceTax')}</span><b>${F.m(s.sourceTax)}</b></li></ul></section>
    <section class="card"><h3>${t('exciseDetail')}</h3>${table(exciseCols(), r.exciseRows, `<tr><td colspan="2">${t('exciseDuty')}</td><td class="num"><b>${F.m(eTotal)}</b></td></tr>`)}</section>`;
}
function viewDetails(p, tab) {
  if (!PRODUCTS[p]) return `${topBar(t('details'))}<main class="sheet pad"><div class="card"><p>${t('noResult')}</p></div></main>${nav('details')}`;
  const r = compute(p);
  const P = PRODUCTS[p];
  const tabs = p === 'loan' ? [['summary', 'tabSummary'], ['monthly', P.monthlyTab], ['yearly', 'tabYearly']]
    : [['summary', 'tabSummary'], ['monthly', P.monthlyTab], ['yearly', 'tabYearly'], ['tax', 'tabTax']];
  const head = `${topBar(`${t(P.title)} — ${t('details')}`, `#/${p}`)}
  <div class="tabs">${tabs.map(([k, lk]) => `<a href="#/details/${p}/${k}" class="${tab === k ? 'on' : ''}">${t(lk)}</a>`).join('')}</div>`;
  if (r.errors.length) return `${head}<main class="sheet pad">${errorsHtml(r.errors)}</main>${nav('details')}`;
  let body;
  if (tab === 'monthly') body = `<section class="card">${table(P.monthlyCols(F, r), r[P.tableKey])}</section>`;
  else if (tab === 'yearly') body = `<section class="card">${table(p === 'loan' ? loanYearCols() : yearCols(), r.years)}</section>`;
  else if (tab === 'tax' && p !== 'loan') body = taxTab(p, r);
  else body = summaryTab(p, r);
  return `${head}<main class="sheet pad">${body}
    <div class="actions"><button class="btn" id="pdf" type="button">${t('savePdf')}</button><button class="btn ghost" id="csv" type="button">${t('saveCsv')}</button>${isNative() ? '' : `<button class="btn ghost wide" id="print" type="button">${t('printBtn')}</button>`}</div>${p === 'loan' ? loanEstNote() : estNote()}</main>${nav('details')}`;
}

/* ---------------- Statement (print) + CSV ---------------- */
function inputsTable(p) {
  const v = ensure(p);
  const rows = PRODUCTS[p].fields(cfg, v).map((f) => {
    let val = v[f.k] ?? '';
    if (f.type === 'seg' || f.type === 'select') { const o = f.options.find((x) => x.v === String(val)); val = o ? optLabel(o) : val; }
    else if (f.type === 'date') val = F.d(val);
    else if (f.type === 'money') val = M(Math.round(Number(val) * 100));
    else if (f.type === 'percent') val = val === '' ? '—' : `${localizeDigits(val, L())}%`;
    else val = val === '' ? '—' : localizeDigits(val, L());
    return `<li><span>${esc(t(f.label))}</span><b>${esc(val)}</b></li>`;
  }).join('');
  return `<ul class="kv">${rows}</ul>`;
}
function statementHtml(p, r) {
  const P = PRODUCTS[p], s = r.summary;
  if (p === 'loan') {
    return `<h1>পূবালী ব্যাংক পিএলসি / PUBALI BANK PLC</h1><h2>${t('statement')} — ${t(P.title)} (${t(P.full)})</h2>
  <p>${t('generatedOn')}: ${F.d(new Date().toISOString().slice(0, 10))}</p>
  ${profile.name.trim() ? `<p>${t('preparedBy')}: ${esc([profile.name, profile.designation, profile.branch].map((x) => x.trim()).filter(Boolean).join(', '))}</p>` : ''}
  <h3>${t('inputs')}</h3>${inputsTable(p)}
  ${loanSummaryTab(r)}
  <h3>${t(P.monthlyTab)}</h3>${table(P.monthlyCols(F, r), r.months)}
  <h3>${t('tabYearly')}</h3>${table(loanYearCols(), r.years)}
  <p class="est">${t('loanEstimate')}</p><p class="est">${t('unofficialShort')}</p>`;
  }
  const eTotal = r.exciseRows.reduce((a, e) => a + e.duty, 0);
  return `<h1>পূবালী ব্যাংক পিএলসি / PUBALI BANK PLC</h1><h2>${t('statement')} — ${t(P.title)} (${t(P.full)})</h2>
  <p>${t('generatedOn')}: ${F.d(new Date().toISOString().slice(0, 10))}</p>
  ${profile.name.trim() ? `<p>${t('preparedBy')}: ${esc([profile.name, profile.designation, profile.branch].map((x) => x.trim()).filter(Boolean).join(', '))}</p>` : ''}
  <h3>${t('inputs')}</h3>${inputsTable(p)}
  <h3>${t('maturityDetail')}</h3>${summaryTab(p, r)}
  <h3>${t(P.monthlyTab)}</h3>${table(P.monthlyCols(F, r), r[P.tableKey])}
  <h3>${t('tabYearly')}</h3>${table(yearCols(), r.years)}
  <h3>${t('exciseDetail')}</h3>${table(exciseCols(), r.exciseRows, `<tr><td colspan="2">${t('exciseDuty')}</td><td class="num"><b>${F.m(eTotal)}</b></td></tr>`)}
  <p class="est">${t('estimateNote')}</p><p class="est">${t('unofficialShort')}</p>`;
}
async function guarded(btn, fn) {
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = t('preparingPdf'); }
  try { await fn(); } catch (err) { if (!(err && /abort|cancel/i.test(String(err.message || err)))) alert(`${t('exportFailed')}\n${err && err.message ? err.message : ''}`); }
  if (btn) { btn.disabled = false; btn.textContent = label; }
}
async function doPdf(p, btn) {
  const r = compute(p);
  if (r.errors.length) return;
  await guarded(btn, async () => {
    const bytes = await makePdf(statementHtml(p, r), (a, b) => `${t('pdfFooter')}   ·   ${t('pageOf', { a: localizeDigits(a, L()), b: localizeDigits(b, L()) })}`);
    await saveFile(`pubali-${p === 'dps' ? 'pps' : p}-statement.pdf`, 'application/pdf', bytes);
  });
}
function doPrint(p) {
  const r = compute(p);
  if (r.errors.length) return;
  $('#print-root').innerHTML = statementHtml(p, r);
  window.print();
}
async function doCsv(p, btn) {
  const r = compute(p);
  if (r.errors.length) return;
  const q = (x) => `"${String(x).replace(/"/g, '""')}"`;
  const plain = (cols, rows) => [cols.map((c) => q(t(c.h))).join(','), ...rows.map((row) => cols.map((c) => q(c.f(row).replace(/<[^>]*>/g, '')) ).join(','))].join('\n');
  const s = r.summary, P = PRODUCTS[p];
  if (p === 'loan') {
    const lrows = [[t('loanAmount'), F.m(s.principal)], [t('monthlyEmi'), F.m(s.emi)], [t('totalInterest'), F.m(s.totalInterest)], [t('totalPayable'), F.m(s.totalPayable)], [t('upfrontCharges'), F.m(s.upfront)], [t('netReceived'), F.m(s.netDisbursed)]];
    const ltext = ['\uFEFF' + q(t('statement') + ' - ' + t(P.title)), '', ...lrows.map((x) => x.map(q).join(',')), '', plain(P.monthlyCols(F, r), r.months), '', plain(loanYearCols(), r.years), '', q(t('loanEstimate'))].join('\n');
    await guarded(btn, () => saveFile('pubali-loan-emi-statement.csv', 'text/csv;charset=utf-8', ltext));
    return;
  }
  const sumRows = [[t('grossAmount'), F.m(s.grossAmount)], [t('sourceTax'), F.m(s.sourceTax)], [t('exciseDuty'), F.m(s.excise)], [t('otherCharges'), F.m(s.otherCharges)], [t('totalDeduction'), F.m(s.totalDeductions)], [t('takeHome'), F.m(s.takeHome)]];
  const text = ['﻿' + q(t('statement') + ' - ' + t(P.title)), '', ...sumRows.map((x) => x.map(q).join(',')), '', plain(P.monthlyCols(F, r), r[P.tableKey]), '', plain(yearCols(), r.years), '', plain(exciseCols(), r.exciseRows), '', q(t('estimateNote'))].join('\n');
  await guarded(btn, () => saveFile(`pubali-${p === 'dps' ? 'pps' : p}-statement.csv`, 'text/csv;charset=utf-8', text));
}

/* ---------------- Settings ---------------- */
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
function setPath(obj, path, val) { const ks = path.split('.'); const last_ = ks.pop(); ks.reduce((o, k) => o[k], obj)[last_] = val; }
function numInput(path, label, suffix = '', blank = false) {
  return `<label class="fld sm"><span class="lbl">${esc(label)}</span><div class="inp"><input data-path="${path}" data-num="1" ${blank ? 'data-blank="1" placeholder="—"' : ''} inputmode="decimal" value="${esc(get(cfg, path) ?? '')}">${suffix ? `<em>${suffix}</em>` : ''}</div></label>`;
}
function selInput(path, label, options, num) {
  return `<label class="fld sm"><span class="lbl">${esc(label)}</span><select data-path="${path}" ${num ? 'data-num="1"' : ''}>${options.map(([v, l]) => `<option value="${v}" ${String(get(cfg, path)) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
}
const SET_ORDER = ['rates', 'tax', 'excise', 'methods', 'defaults', 'other', 'limits', 'theme', 'language', 'exit', 'privacy', 'about'];
const SET_TITLE = { rates: 'sRates', tax: 'sTax', excise: 'sExcise', methods: 'sMethods', defaults: 'sDefaults', other: 'sOther', limits: 'sLimits', theme: 'sTheme', language: 'sLanguage', exit: 'sExit', privacy: 'sPrivacy', about: 'sAbout' };
function settingsSection(key) {
  const slabs = cfg.excise.slabs.map((s, i) => `<div class="slab"><input data-slab="${i}" data-f="upTo" inputmode="numeric" placeholder="${t('sNoLimit')}" value="${s.upTo ?? ''}"><input data-slab="${i}" data-f="duty" inputmode="numeric" value="${s.duty}"><button type="button" class="x" data-del="${i}" aria-label="remove">×</button></div>`).join('');
  const rate = (path, label) => numInput(path, label, '%', true);
  const yrs = (n) => `${localizeDigits(n, L())} ${t('years')}`;
  switch (key) {
    case 'rates': return `<section class="card"><p class="note">${t('sRatesNote')}</p>
      <h4>${t('dps')} — ${t('sPpsRates')}</h4><div class="g2">${[3, 5, 7, 10].map((y) => rate(`defaultRates.dps.${y}`, yrs(y))).join('')}</div>
      <h4>${t('fdr')} — ${t('sFdrRates')}</h4><div class="g2">${[1, 3, 6, 12].map((m) => rate(`defaultRates.fdr.${m}`, m % 12 === 0 ? yrs(m / 12) : `${localizeDigits(m, L())} ${t(m === 1 ? 'month' : 'months')}`)).join('')}</div>
      <h4>${t('tbsd')}</h4>${rate('defaultRates.tbsd', t('rate'))}
      <h4>${t('loan')}</h4>${rate('defaultRates.loan', t('rate'))}</section>`;
    case 'tax': return `<section class="card"><div class="g2">${numInput('tax.submitted', t('submitted'), '%')}${numInput('tax.notSubmitted', t('notSubmitted'), '%')}</div></section>`;
    case 'excise': return `<section class="card"><div class="slabhead"><span>${t('sUpTo')}</span><span>${t('sDuty')}</span></div><div id="slabs">${slabs}</div>
      <button type="button" class="btn ghost" id="addSlab">${t('sAddSlab')}</button></section>`;
    case 'methods': return `<section class="card">
      ${selInput('tbsd.interestMode', t('sTbsdMode'), [['compound', t('tm_compound')], ['payout', t('tm_payout')]])}
      ${selInput('excise.basis', t('sExBasis'), [['principal', t('eb_principal')], ['principal_plus_interest', t('eb_principal_plus_interest')]])}</section>`;
    case 'defaults': return `<section class="card">
      ${selInput('defaults.dpsYears', `${t('dps')} (${t('years')})`, [[3, "3"], [5, "5"], [7, "7"], [10, "10"]].map(([v, l]) => [v, localizeDigits(l, L())]), true)}
      ${selInput('defaults.fdrMonths', `${t('fdr')} (${t('months')})`, [1, 3, 6, 12].map((m) => [m, localizeDigits(m, L())]), true)}
      ${numInput('tbsd.minMonths', t('sTbsdMin'))}
      <label class="fld sm"><span class="lbl">${t('sTbsdTenures')}</span><div class="inp"><input id="tbsdTen" value="${cfg.tbsd.tenures.join(', ')}"></div></label>
      ${selInput('defaults.tbsdMonths', `${t('tbsd')} (${t('months')})`, cfg.tbsd.tenures.map((m) => [m, localizeDigits(m, L())]), true)}</section>`;
    case 'other': return `<section class="card"><div class="g3">${['dps', 'fdr', 'tbsd'].map((k) => numInput(`otherCharges.${k}`, t(k))).join('')}</div></section>`;
    case 'limits': return `<section class="card">${['dps', 'fdr', 'tbsd', 'loan'].map((k) => `<h4>${t(k)}</h4><div class="g2">${numInput(`limits.${k}.min`, t('sMin'))}${numInput(`limits.${k}.max`, t('sMax'))}</div>`).join('')}</section>`;
    case 'theme': return `<section class="card"><div class="themes">${THEMES.map((k) => `<button type="button" class="swatch ${theme === k ? 'on' : ''}" data-theme="${k}"><i class="sw-${k}"></i><span>${t(`th_${k}`)}</span></button>`).join('')}</div></section>`;
    case 'language': return `<section class="card"><div class="seg">${[['en', 'langEn'], ['bn', 'langBn']].map(([c, k]) => `<button type="button" class="${L() === c ? 'on' : ''}" data-lang="${c}">${t(k)}</button>`).join('')}</div></section>`;
    case 'exit': return `<section class="card"><p class="note">${t('sExitNote')}</p><div class="seg">${[[1, 'sOn'], [0, 'sOff']].map(([v, k]) => `<button type="button" class="${(cfg.confirmExit !== false) === !!v ? 'on' : ''}" data-exit="${v}">${t(k)}</button>`).join('')}</div></section>`;
    case 'privacy': return `<section class="card legal"><h3>${t('discHead')}</h3>${[1, 2, 3, 4, 5].map((n) => `<p>${t(`disc${n}`)}</p>`).join('')}
      <h3>${t('privHead')}</h3>${[1, 2, 3, 4].map((n) => `<p>${t(`priv${n}`)}</p>`).join('')}</section>`;
    default: return `<section class="card about"><ul class="kv"><li><span>${t('version')}</span><b>${APP_VERSION}</b></li>
      <li><span>${t('sDeveloper')}</span><b>${t('developerName')}</b></li>
      <li><span>${t('sDevMail')}</span><b><a class="mail" href="mailto:islandertechnologies@gmail.com">islandertechnologies@gmail.com</a></b></li></ul>
      <p class="note">${t('unofficialShort')}</p></section>`;
  }
}
function viewSettings(sec) {
  if (SET_TITLE[sec]) return `${topBar(t(SET_TITLE[sec]), '#/settings')}<main class="sheet pad">${settingsSection(sec)}<p class="note center" id="saved"></p></main>${nav('settings')}`;
  return `${topBar(t('settings'))}<main class="sheet pad">
  <p class="note">${t('sSettingsHint')}</p>
  <section class="card menu">${SET_ORDER.map((k) => `<a class="mrow" href="#/settings/${k}"><span>${t(SET_TITLE[k])}</span><i>›</i></a>`).join('')}</section>
  <button type="button" class="btn ghost danger" id="reset">${t('sReset')}</button>
  <p class="note center">${t('version')} ${APP_VERSION}</p>
</main>${nav('settings')}`;
}
function bindSettings() {
  const flash = () => { const s = $('#saved'); if (s) s.textContent = `✓ ${t('sSaved')}`; };
  const commit = () => { saveConfig(cfg); flash(); };
  app.addEventListener('change', onSettingsChange);
  function onSettingsChange(e) {
    const el = e.target;
    if (el.dataset.path) {
      let val = el.value.trim();
      if (el.dataset.num) {
        const n = Number(val);
        if (val === '' && el.dataset.blank) val = '';
        else { if (val === '' || Number.isNaN(n)) return; val = n; }
      }
      setPath(cfg, el.dataset.path, val); commit();
      if (el.dataset.path.startsWith('defaultRates.')) { for (const k of Object.keys(vals)) vals[k].rateEdited = false; store(VKEY, vals); } // new defaults apply again
    } else if (el.dataset.slab !== undefined) {
      const i = Number(el.dataset.slab), f = el.dataset.f, raw = el.value.trim();
      if (f === 'upTo') cfg.excise.slabs[i].upTo = raw === '' ? null : Number(raw);
      else cfg.excise.slabs[i].duty = Number(raw) || 0;
      commit();
    } else if (el.id === 'tbsdTen') {
      const list = el.value.split(',').map((x) => parseInt(x, 10)).filter((n) => n > 0);
      if (list.length) { cfg.tbsd.tenures = [...new Set(list)].sort((a, b) => a - b); commit(); render(); }
    }
  }
  app.addEventListener('click', onSettingsClick);
  function onSettingsClick(e) {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.exit !== undefined) { cfg.confirmExit = el.dataset.exit === '1'; commit(); render(); return; }
    if (el.dataset.lang) { setLang(el.dataset.lang); render(); return; }
    if (el.dataset.theme) { theme = el.dataset.theme; try { localStorage.setItem('pbdc.theme', theme); } catch (err) { /* ignore */ } applyTheme(); render(); return; }
    if (el.id === 'addSlab') { cfg.excise.slabs.push({ upTo: null, duty: 0 }); commit(); render(); }
    else if (el.dataset.del !== undefined) { cfg.excise.slabs.splice(Number(el.dataset.del), 1); commit(); render(); }
    else if (el.id === 'reset' && confirm(t('sConfirmReset'))) { cfg = resetConfig(); vals = {}; store(VKEY, vals); render(); }
  }
  settingsCleanup = () => { app.removeEventListener('change', onSettingsChange); app.removeEventListener('click', onSettingsClick); };
}
let settingsCleanup = null;

/* ---------------- Router ---------------- */
let renderedHash = null;
function render() {
  settingsCleanup?.(); settingsCleanup = null;
  const [page = '', a, b] = location.hash.replace(/^#\/?/, '').split('/');
  let html;
  if (PRODUCTS[page]) html = viewCalc(page);
  else if (page === 'details') html = viewDetails(PRODUCTS[a] ? a : last, b || 'summary');
  else if (page === 'settings') html = viewSettings(a);
  else if (page === 'profile') html = viewProfile();
  else html = viewHome();
  const isHome = !PRODUCTS[page] && !['details', 'settings', 'profile'].includes(page);
  app.classList.toggle('is-home', isHome);
  app.innerHTML = html;
  document.title = `${t('appTitle')} | Pubali Bank`;
  if (PRODUCTS[page]) bindCalc(page);
  else if (page === 'details') {
    const p = PRODUCTS[a] ? a : last;
    $('#print')?.addEventListener('click', () => doPrint(p));
    $('#pdf')?.addEventListener('click', (e) => doPdf(p, e.currentTarget));
    $('#csv')?.addEventListener('click', (e) => doCsv(p, e.currentTarget));
  } else if (page === 'settings') bindSettings();
  else if (page === 'profile') bindProfile();
  if (location.hash !== renderedHash) window.scrollTo(0, 0); // keep the scroll position when only a setting changed
  renderedHash = location.hash;
}
function showSplash() {
  const d = document.createElement('div');
  d.id = 'splash';
  d.innerHTML = `<img src="img/logo-full.png" alt="Pubali Bank PLC"><small>${t('version')} ${APP_VERSION}</small>`;
  document.body.appendChild(d);
  setTimeout(() => d.classList.add('out'), 1400);
  setTimeout(() => d.remove(), 1900);
}
/* Android back button: go back inside the app; on Home ask before exiting (Settings > Ask before exit). */
function askExit() {
  if (document.getElementById('exitdlg')) return;
  const d = document.createElement('div');
  d.id = 'exitdlg';
  d.innerHTML = `<div class="box" role="dialog"><h3>${t('exitTitle')}</h3><p>${t('exitMsg')}</p><div class="acts"><button type="button" class="btn ghost" data-x="no">${t('exitNo')}</button><button type="button" class="btn" data-x="yes">${t('exitYes')}</button></div></div>`;
  d.addEventListener('click', (e) => {
    const x = e.target.dataset && e.target.dataset.x;
    if (x === 'yes') plug('App')?.exitApp(); else if (x === 'no' || e.target === d) d.remove();
  });
  document.body.appendChild(d);
}
if (isNative()) {
  const A = plug('App');
  A?.addListener('backButton', () => {
    const dlg = document.getElementById('exitdlg');
    if (dlg) { dlg.remove(); return; }
    const onHome = !location.hash || location.hash === '#' || location.hash === '#/';
    if (!onHome) { if (history.length > 1) history.back(); else location.hash = '#/'; return; }
    if (cfg.confirmExit !== false) askExit(); else A.exitApp();
  });
}
setLang(L());
applyTheme();
window.addEventListener('hashchange', render);
render();
showSplash();
