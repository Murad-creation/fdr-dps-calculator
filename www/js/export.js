// File export helpers: PDF (generated in-app, no library) and file saving that works in a normal browser
// AND inside the Android WebView (where <a download>/window.print do nothing).
//
// PDF: the statement HTML is laid out off-screen, cut into A4 pages at row boundaries, each page is drawn to a
// canvas (so Bangla text renders exactly as on screen) and stored as a JPEG inside a minimal hand-written PDF.

const PAGE_W = 794, PAGE_H = 1123, MARGIN = 40, SCALE = 2; // A4 at 96 dpi
const BODY_W = PAGE_W - MARGIN * 2, BODY_H = PAGE_H - MARGIN * 2 - 14; // 14px reserved for the footer

const PDF_CSS = `
.pdfdoc{font-family:system-ui,-apple-system,"Noto Sans Bengali","Noto Sans","Segoe UI",Arial,sans-serif;font-size:12px;color:#111;line-height:1.35}
.pdfdoc h1{font-size:19px;margin:0 0 2px;color:#0b5a26}.pdfdoc h2{font-size:14px;margin:0 0 8px}
.pdfdoc h3{font-size:13px;margin:12px 0 4px;color:#0d7a33}.pdfdoc p{margin:3px 0}
.pdfdoc .card{border:0;padding:0;margin:0}.pdfdoc .card h3{display:none}
.pdfdoc ul{list-style:none;margin:0;padding:0}
.pdfdoc .kv li{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #e3e8e5}
.pdfdoc .kv li span{color:#333}.pdfdoc .kv li b{text-align:right}
.pdfdoc .kv .neg b{color:#c0392b}.pdfdoc .kv .strong b{color:#0d7a33}
.pdfdoc .kv .take{background:#eaf8f0;color:#085a26;border-radius:8px;padding:9px 10px;margin-top:6px;font-size:15px;font-weight:700}
.pdfdoc table{width:100%;border-collapse:collapse;font-size:10.5px}
.pdfdoc th{background:#0d7a33;color:#fff;padding:5px 6px;text-align:left;font-weight:600}
.pdfdoc td{padding:4px 6px;border-bottom:1px solid #e3e8e5}
.pdfdoc th.num,.pdfdoc td.num{text-align:right}
.pdfdoc tfoot td{font-weight:700;background:#f2f7f4}
.pdfdoc .est,.pdfdoc .note{font-size:10.5px;color:#555;margin-top:8px}
.pdfdoc .tablewrap{overflow:visible}
`;

const XHTML = 'http://www.w3.org/1999/xhtml';

function nextFrame() { return new Promise((r) => requestAnimationFrame(() => r())); }

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('render failed'));
    img.src = src;
  });
}

/** Where to cut the document so that no row/heading/paragraph is split across two pages. */
function pageBreaks(host, doc) {
  const base = doc.getBoundingClientRect().top;
  const atoms = [...doc.querySelectorAll('h1,h2,h3,p,tr,li')].filter((e) => e.offsetParent !== null && e.getBoundingClientRect().height > 0).map((e) => {
    const r = e.getBoundingClientRect();
    return { tag: e.tagName, top: r.top - base, bottom: r.bottom - base };
  });
  const total = doc.getBoundingClientRect().height;
  const breaks = [0];
  let cur = 0;
  for (let guard = 0; guard < 500; guard++) {
    if (total - cur <= BODY_H) break;
    const limit = cur + BODY_H;
    const idx = atoms.findIndex((a) => a.top >= cur - 0.5 && a.bottom > limit);
    let cut = limit;
    if (idx > 0 && atoms[idx].top > cur + 1) {
      cut = atoms[idx].top;
      // keep a heading together with what follows it
      let k = idx - 1;
      while (k >= 0 && /^H[1-3]$/.test(atoms[k].tag) && atoms[k].top > cur + 1) { cut = atoms[k].top; k--; }
    }
    if (cut <= cur + 1) cut = limit;
    breaks.push(cut);
    cur = cut;
  }
  return { breaks, total };
}

async function renderPages(html, footerFor) {
  const host = document.createElement('div');
  host.style.cssText = `position:absolute;left:-10000px;top:0;width:${BODY_W}px;background:#fff`;
  host.innerHTML = `<style>${PDF_CSS}</style><div class="pdfdoc">${html}</div>`;
  document.body.appendChild(host);
  try {
    await nextFrame();
    const doc = host.querySelector('.pdfdoc');
    const { breaks, total } = pageBreaks(host, doc);
    const docXhtml = new XMLSerializer().serializeToString(doc);
    const pages = [];
    for (let i = 0; i < breaks.length; i++) {
      const top = breaks[i], end = i + 1 < breaks.length ? breaks[i + 1] : total;
      const h = Math.ceil(end - top);
      const footer = footerFor(i + 1, breaks.length).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}"><foreignObject x="0" y="0" width="${PAGE_W}" height="${PAGE_H}">`
        + `<div xmlns="${XHTML}" style="position:relative;width:${PAGE_W}px;height:${PAGE_H}px;background:#fff;overflow:hidden">`
        + `<style>${PDF_CSS}</style>`
        + `<div style="position:absolute;left:${MARGIN}px;top:${MARGIN}px;width:${BODY_W}px;height:${h}px;overflow:hidden">`
        + `<div style="position:absolute;left:0;top:${-Math.floor(top)}px;width:${BODY_W}px">${docXhtml}</div></div>`
        + `<div style="position:absolute;left:${MARGIN}px;right:${MARGIN}px;bottom:18px;font:10px system-ui,'Noto Sans Bengali',Arial,sans-serif;color:#666;display:flex;justify-content:space-between"><span>${footer}</span></div>`
        + `</div></foreignObject></svg>`;
      const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      const canvas = document.createElement('canvas');
      canvas.width = PAGE_W * SCALE; canvas.height = PAGE_H * SCALE;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', 0.88); // throws if the canvas was tainted
      pages.push(b64ToBytes(url.slice(url.indexOf(',') + 1)));
    }
    return pages;
  } finally { host.remove(); }
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Minimal PDF: one full-page JPEG per A4 page. */
function jpegsToPdf(jpegs) {
  const enc = new TextEncoder();
  const parts = []; let len = 0; const offsets = [];
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); push(body); push('\nendobj\n'); };
  const W = 595.28, H = 841.89;
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const pageObjs = jpegs.map((_, i) => 3 + i * 3);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pageObjs.map((n) => `${n} 0 R`).join(' ')}] /Count ${jpegs.length} >>`);
  jpegs.forEach((jpg, i) => {
    const pn = 3 + i * 3, cn = pn + 1, inn = pn + 2;
    obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${inn} 0 R >> >> /Contents ${cn} 0 R >>`);
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(cn, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    offsets[inn] = len;
    push(`${inn} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${PAGE_W * SCALE} /Height ${PAGE_H * SCALE} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
    push(jpg); push('\nendstream\nendobj\n');
  });
  const count = 3 + jpegs.length * 3;
  const xref = len;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(len); let p = 0;
  for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}

/** html: the statement markup; footerFor(page, pages) -> footer text. Resolves to PDF bytes. */
export async function makePdf(html, footerFor) {
  const pages = await renderPages(html, footerFor);
  return jpegsToPdf(pages);
}

/* ---------------- saving / sharing ---------------- */
const cap = () => window.Capacitor;
export const isNative = () => !!(cap() && typeof cap().isNativePlatform === 'function' && cap().isNativePlatform());
export const plug = (name) => {
  const C = cap();
  try { return (C.Plugins && C.Plugins[name]) || (C.registerPlugin ? C.registerPlugin(name) : null); } catch (e) { return null; }
};

/**
 * data: string (text) or Uint8Array (binary). On Android the file is written to the app cache and the system
 * share sheet opens (Save to Drive / Files, WhatsApp, Gmail, PDF viewer...). In a browser it downloads.
 */
export async function saveFile(name, mime, data) {
  const isText = typeof data === 'string';
  if (isNative()) {
    const FS = plug('Filesystem'), SH = plug('Share');
    if (!FS || !SH) throw new Error('native plugins missing');
    const res = await FS.writeFile(isText
      ? { path: name, data, directory: 'CACHE', encoding: 'utf8' }
      : { path: name, data: bytesToB64(data), directory: 'CACHE' });
    await SH.share({ title: name, url: res.uri, dialogTitle: name });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: mime }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
