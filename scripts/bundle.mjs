// Builds ONE self-contained HTML file from www/ that runs offline by double-clicking it (file://).
// Why: browsers block <script type="module"> imports from file://, so the normal www/ folder needs a web server.
// This script inlines every ES module (tiny CommonJS-style wrapper), the CSS and the images. No dependencies.
// It also adds the PC layout from desktop/ (3-column page on windows >= 1000px wide). www/ itself is never modified:
// the layout is injected into the bundled copy only, so the mobile app / APK / IPA stay exactly as they are.
//
//   node scripts/bundle.mjs [output.html]      (default: dist/deposit-calculator.html)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WWW = join(ROOT, 'www');
const OUT = resolve(process.argv[2] || join(ROOT, 'dist', 'deposit-calculator.html'));
const MIME = { '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

const dataUri = (file) => `data:${MIME[extname(file)]};base64,${readFileSync(join(WWW, file)).toString('base64')}`;
// Replace "img/xxx.png" references (in JS, CSS, HTML) by data URIs.
const inlineImages = (text) => text.replace(/(?<![\w/.-])img\/[\w.-]+\.(?:png|svg|jpe?g)/g, (m) => (existsSync(join(WWW, m)) ? dataUri(m) : m));

const mods = new Map(); // id (path relative to www/js, no extension issues) -> transformed code
const idOf = (abs) => relative(join(WWW, 'js'), abs).split('\\').join('/');
const specs = (list) => list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
  const [a, b] = x.split(/\s+as\s+/);
  return { from: a.trim(), to: (b || a).trim() };
});

const DESK = join(ROOT, 'desktop');
// Hook the PC layout into the bundled copy of app.js: render() first asks the desktop module whether it handles the page.
function addDesktop(src) {
  const hookAt = "  let html;\n  if (PRODUCTS[page]) html = viewCalc(page);";
  if (!src.includes(hookAt)) throw new Error('bundle: render() in app.js changed, cannot attach the desktop layout');
  src = src.replace(hookAt, () => `  if (globalThis.__pbdcDesk && globalThis.__pbdcDesk.handle(page, a, b)) return;\n${hookAt}`);
  const deskId = load(join(DESK, 'desktop.js'));
  const names = ['app', 'PRODUCTS', 't', 'esc', 'ICONS', 'ensure', 'compute', 'errorsHtml', 'table', 'yearCols', 'loanYearCols', 'taxTab', 'summaryTab',
    'fieldsHtml', 'bindCalc', 'viewSettings', 'bindSettings', 'viewProfile', 'bindProfile', 'doPdf', 'doCsv', 'doPrint', 'render', 'F', 'isNative', 'setLang'];
  return `${src}
globalThis.__pbdcDesk = __req('${deskId}').create({ ${names.join(', ')}, L, version: APP_VERSION, getLast: () => last, getProfile: () => profile });
render();`;
}

function load(abs) {
  const id = idOf(abs);
  if (mods.has(id)) return id;
  mods.set(id, ''); // placeholder against cycles
  let src = readFileSync(abs, 'utf8');
  const exported = [];
  const dep = (rel) => load(resolve(dirname(abs), rel));

  // import { a, b as c } from './x.js';
  src = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)';?[ \t]*$/gm, (_, list, rel) => {
    const d = dep(rel);
    return `const { ${specs(list).map((s) => (s.from === s.to ? s.from : `${s.from}: ${s.to}`)).join(', ')} } = __req('${d}');`;
  });
  // export { a, b } from './x.js';
  src = src.replace(/^export\s*\{([^}]*)\}\s*from\s*'(\.[^']+)';?[ \t]*$/gm, (_, list, rel) => {
    const d = dep(rel);
    return `{ const __m = __req('${d}'); ${specs(list).map((s) => `__exp.${s.to} = __m.${s.from};`).join(' ')} }`;
  });
  // export { a, b };   (local names)
  src = src.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_, list) => {
    specs(list).forEach((s) => exported.push(s));
    return '';
  });
  // export const/let/function/async function/class name
  src = src.replace(/^export\s+((?:async\s+)?function\s*\*?\s*|const\s+|let\s+|class\s+)([A-Za-z_$][\w$]*)/gm, (_, kw, name) => {
    exported.push({ from: name, to: name });
    return `${kw}${name}`;
  });
  if (/^\s*(import|export)\s/m.test(src.replace(/`[^`]*`/gs, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''))) {
    throw new Error(`Unhandled import/export syntax in ${id}`);
  }
  if (id === 'app.js') src = addDesktop(src, abs);
  src += `\n${exported.map((s) => `__exp.${s.to} = ${s.from};`).join('\n')}\n`;
  mods.set(id, src);
  return id;
}

const entry = load(join(WWW, 'js', 'app.js'));
const defs = [...mods].map(([id, code]) => `__def('${id}', function (__req, __exp) {\n${code}\n});`).join('\n\n');
const runtime = `(function () {
  var defs = {}, cache = {};
  function __def(id, fn) { defs[id] = fn; }
  function __req(id) {
    if (cache[id]) return cache[id];
    var exp = cache[id] = {};
    defs[id](__req, exp);
    return exp;
  }
${defs.split('\n').map((l) => '  ' + l).join('\n')}
  __req('${entry}');
})();`;

let html = readFileSync(join(WWW, 'index.html'), 'utf8');
const css = inlineImages(readFileSync(join(WWW, 'css', 'style.css'), 'utf8'));
const deskCss = readFileSync(join(DESK, 'desktop.css'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="css\/style\.css">/, () => `<style>\n${css}\n${deskCss}\n</style>`);
html = html.replace(/<script type="module" src="js\/app\.js"><\/script>/, () => `<script>\n${inlineImages(runtime).replace(/<\/script/gi, '<\\/script')}\n</script>`);
html = inlineImages(html); // favicon
if (/type="module"|href="css\/|src="js\//.test(html)) throw new Error('index.html still references external files');

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
console.log(`Wrote ${relative(ROOT, OUT)} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB, ${mods.size} modules)`);
