// Builds every market/language page into dist/.   Usage: node core/build.mjs
// No dependencies (Node 18+).
//
// Where things come from:
//   site.config.json                  global settings, section order, shared numbers
//   markets/<market>/market.json      Telegram bot, video, URL path, languages
//   markets/<market>/i18n/<lang>.json market-specific text (overrides section text)
//   packages/<pkg>/data.json          sizes and prices        packages/<pkg>/i18n/<lang>.json  package text
//   sections/<name>/section.html      markup                  sections/<name>/i18n/<lang>.json section text
//   sections/<name>/section.css|js    optional, bundled into assets/site.css|js
//
// Template tokens (inside section.html / card.html / item html):
//   {{t:key}}      text from the section's i18n (escaped; **bold**, *highlight*, {{var}} supported)
//   {{a:key}}      same, plain text for attributes
//   {{v:name}}     a variable (shared vars, package vars, market values)
//   {{tg:place}}   SendPulse Telegram link for a placement (hero, popup, ...)
//   {{reg:place}}  registration link for a placement  ({{reg:@name}} = placement taken from value 'name')
//   {{link:name}}  link from site.config.json → links
//   {{icon:name}}  inline SVG icon from core/icons.mjs
//   {{asset:path}} path to a file in assets/
//   {{list:key|file.html}}  repeat file.html for each item of the i18n array "key"
//   {{packages}}   offer cards (offer section only)    {{langSwitch}} {{video}} {{config}}
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS } from './icons.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const readText = (p) => readFileSync(join(ROOT, p), 'utf8');
const exists = (p) => existsSync(join(ROOT, p));

export const config = readJson('site.config.json');
// Build ONE market as its own website (pages at the root):  MARKET=iran node core/build.mjs
// Without MARKET every market is built into one site under /<path>/ (plus a chooser at /).
export const SINGLE = process.env.MARKET || (process.argv.find((a) => a.startsWith('--market=')) || '').split('=')[1] || '';
const RTL = new Set(['fa', 'ar', 'ur']);
const LANG_NAME = { en: 'English', fa: 'فارسی', am: 'አማርኛ' };
const OG_LOCALE = { en: 'en_US', fa: 'fa_IR', am: 'am_ET' };
// Critical self-hosted file for the first text paint. Paths are relative to the site root.
// Amharic is not preloaded: the Ethiopic file is ~198KB and would compete with the hero image.
// It still loads from this origin as soon as site.css is parsed.
const FONT_PRELOAD = {
  en: 'assets/fonts/poppins-latin-600.woff2',
  fa: 'assets/fonts/vazirmatn-arabic.woff2'
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const get = (o, path) => (path === '.' ? o && o['.'] : path.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o));
const money = (n) => '$' + (n % 1 ? n.toFixed(2) : String(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const merge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) && a && typeof a[k] === 'object' ? merge(a[k], v) : v;
  return out;
};

export function loadMarket(id) {
  const m = readJson(`markets/${id}/market.json`);
  m.id = id;
  m.i18n = {};
  for (const l of m.languages) m.i18n[l] = exists(`markets/${id}/i18n/${l}.json`) ? readJson(`markets/${id}/i18n/${l}.json`) : {};
  return m;
}
export function loadPackage(id) {
  const p = readJson(`packages/${id}/data.json`);
  p.id = id;
  p.card = readText(`packages/${id}/card.html`);
  p.i18n = (l) => readJson(`packages/${id}/i18n/${l}.json`);
  return p;
}
export const sectionText = (name, lang) => readJson(`sections/${name}/i18n/${lang}.json`);

// Shared variables available as {{name}} in any text
export function buildVars(market) {
  const vars = { ...config.vars };
  const pkgs = config.offerPackages.map(loadPackage);
  for (const p of pkgs) {
    Object.assign(vars, p.vars);
    vars[p.id + 'From'] = money(Math.min(...p.sizes.map((s) => s.price)));
  }
  vars.maxSize = pkgs.flatMap((p) => p.sizes.map((s) => s.label)).sort((a, b) => parseFloat(b.slice(1)) - parseFloat(a.slice(1)))[0];
  vars.videoAmount = market.video.amount;
  return vars;
}

function textToHtml(value, vars, where) {
  if (typeof value !== 'string') throw new Error(`Missing text: ${where}`);
  const holes = value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
    if (vars[k] === undefined) throw new Error(`Unknown {{${k}}} in ${where}`);
    return '\u0001' + vars[k] + '\u0002';
  });
  return esc(holes)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\u0001/g, '<bdi class="num">').replace(/\u0002/g, '</bdi>');
}
function textToAttr(value, vars, where) {
  if (typeof value !== 'string') throw new Error(`Missing text: ${where}`);
  return esc(value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
    if (vars[k] === undefined) throw new Error(`Unknown {{${k}}} in ${where}`);
    return vars[k];
  }).replace(/\*\*?/g, ''));
}

const relRoot = (out) => '../'.repeat(out.split('/').length - 1);

function siteBase(market) {
  return (market.siteUrl || config.siteUrl || '').replace(/\/$/, '');
}
function pageUrl(market, lang) {
  const base = siteBase(market);
  return base ? base + '/' + pageDir(market, lang) : '';
}
function trackingEnabled() {
  const t = config.tracking || {};
  return Boolean(t.gtmId || t.metaPixelId);
}

function securityHeaders() {
  const { gtmId, metaPixelId } = config.tracking || {};
  const script = ["'self'"];
  const connect = ["'self'"];
  const img = ["'self'", 'data:'];
  const frame = ["'self'", 'https://www.youtube-nocookie.com', 'https://www.youtube.com'];
  if (gtmId) {
    script.push('https://www.googletagmanager.com', "'unsafe-inline'");
    connect.push('https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com');
    img.push('https://www.google-analytics.com', 'https://www.googletagmanager.com');
  }
  if (metaPixelId) {
    script.push('https://connect.facebook.net', "'unsafe-inline'");
    connect.push('https://www.facebook.com', 'https://connect.facebook.net');
    img.push('https://www.facebook.com');
  }
  const uniq = (list) => [...new Set(list)].join(' ');
  const csp = [
    "default-src 'self'",
    `script-src ${uniq(script)}`,
    "style-src 'self'",
    "font-src 'self'",
    `img-src ${uniq(img)}`,
    "media-src 'self'",
    `frame-src ${uniq(frame)}`,
    `connect-src ${uniq(connect)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://my.wemastertrade.com https://t.me https://r.bothelp.io https://tg.pulse.is",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests'
  ].join('; ');
  return [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  X-Frame-Options: DENY',
    '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    `  Content-Security-Policy: ${csp}`,
    ''
  ].join('\n');
}

function writeSeoFiles(pages) {
  if (!SINGLE) return;
  const market = pages[0] && pages[0].market;
  const base = market && siteBase(market);
  if (!base) return;
  const xDefault = pageUrl(market, market.languages[0]);
  const urls = pages.map((p) => {
    const loc = pageUrl(p.market, p.lang);
    const alternates = pages.map((q) => `    <xhtml:link rel="alternate" hreflang="${q.lang}" href="${esc(pageUrl(q.market, q.lang))}"/>`).join('\n');
    return `  <url>\n    <loc>${esc(loc)}</loc>\n${alternates}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(xDefault)}"/>\n  </url>`;
  }).join('\n');
  writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`);
  writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`);
}

export function telegramLink(market, lang, place) {
  const tg = market.telegram;
  const placement = String(place || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (tg.pulseStart) {
    const srcLang = lang === market.languages[0] ? market.code : market.code + lang;
    const src = `src_${tg.pulseRegion}_lp${srcLang}_${placement}`;
    return `https://tg.pulse.is/${tg.bot}?start=${tg.pulseStart}&src=${src}`;
  }
  const code = market.code + (lang === market.languages[0] ? '' : '-' + lang);
  if (tg.bothelpStart) {
    const q = new URLSearchParams({ domain: tg.bot, start: tg.bothelpStart, utm_medium: 'landing', utm_content: place, lp_market: market.code, lp_lang: lang });
    return 'https://r.bothelp.io/tg?' + q.toString();
  }
  return `https://t.me/${tg.bot}?start=lp_${code}_${placement}`;
}
export function registerLink(market, lang, place) {
  const q = new URLSearchParams({ utm_source: 'landing', utm_medium: market.code, utm_campaign: 'lp_' + lang, utm_content: place });
  return config.links.register + '?' + q.toString();
}

function render(tpl, ctx, where) {
  return tpl.replace(/\{\{(\w+)(?::([^}|]+)(?:\|([^}]+))?)?\}\}/g, (m, kind, arg, extra) => {
    switch (kind) {
      case 't': return textToHtml(get(ctx.text, arg), ctx.vars, `${where} → ${arg}`);
      case 'a': return textToAttr(get(ctx.text, arg), ctx.vars, `${where} → ${arg}`);
      case 'v': { const v = get(ctx.values, arg); if (v === undefined) throw new Error(`Unknown value ${arg} in ${where}`); return esc(v); }
      case 'tg': return esc(telegramLink(ctx.market, ctx.lang, arg[0] === '@' ? ctx.values[arg.slice(1)] : arg));
      case 'reg': return esc(registerLink(ctx.market, ctx.lang, arg[0] === '@' ? ctx.values[arg.slice(1)] : arg));
      case 'link': { const v = config.links[arg]; if (!v) throw new Error(`Unknown link ${arg}`); return esc(v); }
      case 'icon': if (!ICONS[arg]) throw new Error(`Unknown icon ${arg} in ${where}`); return ICONS[arg];
      case 'asset': return ctx.root + 'assets/' + arg;
      case 'list': {
        const items = get(ctx.text, arg);
        if (!Array.isArray(items)) throw new Error(`${arg} is not a list in ${where}`);
        const itemTpl = readText(`${ctx.dir}/${extra}`);
        return items.map((it, i) => render(itemTpl, { ...ctx, text: typeof it === 'string' ? { '.': it } : it, values: { ...ctx.values, index: i + 1 } }, `${where} → ${arg}[${i}]`)).join('');
      }
      case 'packages': return renderPackages(ctx);
      case 'langSwitch': return renderLangSwitch(ctx);
      case 'video': return renderVideo(ctx);
      default: throw new Error(`Unknown token ${m} in ${where}`);
    }
  });
}

function renderPackages(ctx) {
  const pkgs = config.offerPackages.map(loadPackage);
  const showTabs = pkgs.length > 1;
  const tabs = showTabs ? pkgs.map((p, i) => {
    const t = p.i18n(ctx.lang);
    return `<button type="button" class="tab tab-${p.color}" role="tab" id="tab-${p.id}" aria-controls="pkg-${p.id}" aria-selected="${i === 0}">${esc(t.name)}</button>`;
  }).join('') : '';
  const panels = pkgs.map((p, i) => {
    const t = p.i18n(ctx.lang);
    const cards = p.sizes.map((s, j) => render(p.card, {
      ...ctx, dir: `packages/${p.id}`, text: merge(ctx.text, t),
      values: { ...ctx.values, size: s.label, price: money(s.price), list: s.list ? money(s.list) : '', featured: j === p.featured ? 'is-featured' : '', color: p.color, place: `${p.id}_${s.label.replace('$', '')}` }
    }, `packages/${p.id}/card.html`).replace(/<s class="list num">\s*<\/s>/g, '')).join('');
    const panelAttrs = showTabs
      ? ` role="tabpanel" id="pkg-${p.id}" aria-labelledby="tab-${p.id}"${i === 0 ? '' : ' hidden'}`
      : ` id="pkg-${p.id}"`;
    return `<div class="pkg-panel"${panelAttrs}>
<p class="pkg-lead">${textToHtml(t.lead, ctx.vars, `packages/${p.id} lead`)}</p>
<div class="pkg-grid">${cards}</div></div>`;
  }).join('');
  const tablist = showTabs ? `<div class="tabs" role="tablist" aria-label="${textToAttr(ctx.text.tabsLabel, ctx.vars, 'offer tabsLabel')}">${tabs}</div>` : '';
  return `${tablist}${panels}`;
}

// Folder of a market/language page, relative to the site root ('' = the root itself)
const pageDir = (m, l) => (m.path ? m.path + '/' : '') + (l === m.languages[0] ? '' : l + '/');

function renderLangSwitch(ctx) {
  const m = ctx.market;
  return `<nav class="lang-switch" aria-label="${textToAttr(ctx.text.langLabel, ctx.vars, 'header langLabel')}">` + m.languages.map((l) => {
    const href = (ctx.root + pageDir(m, l)) || './';
    return `<a href="${href}" lang="${l}" hreflang="${l}"${l === ctx.lang ? ' aria-current="page"' : ''}>${LANG_NAME[l]}</a>`;
  }).join('') + '</nav>';
}

const IMG_WIDTHS = [640, 800];
const IMG_SIZES = '(max-width: 768px) calc(100vw - 48px), 520px';

function imageVariants(file) {
  if (!file) return [];
  if (!/\.(jpe?g|png|webp)$/i.test(file)) return [file];
  const out = [file, ...IMG_WIDTHS.map((w) => file.replace(/(\.\w+)$/, `-${w}$1`))];
  if (/\.jpe?g$/i.test(file)) {
    const webp = file.replace(/\.jpe?g$/i, '.webp');
    out.push(webp, ...IMG_WIDTHS.map((w) => file.replace(/\.jpe?g$/i, `-${w}.webp`)));
  }
  return out;
}
function srcsetFor(root, file, ext) {
  const rels = [];
  for (const w of IMG_WIDTHS) {
    const rel = file.replace(/(\.\w+)$/, `-${w}${ext}`);
    if (exists(rel)) rels.push(`${root}${esc(rel)} ${w}w`);
  }
  const full = file.replace(/(\.\w+)$/, ext);
  if (exists(full)) rels.push(`${root}${esc(full)} 960w`);
  return rels.join(', ');
}

function renderVideo(ctx) {
  // Self-hosted MP4 when market.json → video.file is set (works where YouTube is blocked), else YouTube.
  // The file is not requested until the visitor clicks play (see sections/hero/section.js).
  const v = ctx.market.video;
  const alt = textToAttr(ctx.text.videoCaption, ctx.vars, 'hero videoCaption');
  const label = textToAttr(ctx.text.videoLabel, ctx.vars, 'hero videoLabel');
  const src = v.file ? `data-src="${ctx.root}${esc(v.file)}"` : `data-youtube="${esc(v.youtubeId)}"`;
  const fallback = v.file ? `${ctx.root}${esc(v.file)}` : `https://www.youtube.com/watch?v=${esc(v.youtubeId)}`;
  const jpg = srcsetFor(ctx.root, v.thumb, v.thumb.match(/\.\w+$/)[0]);
  const webp = srcsetFor(ctx.root, v.thumb, '.webp');
  const sizes = ` sizes="${IMG_SIZES}"`;
  const source = webp ? `<source type="image/webp" srcset="${webp}"${sizes}>` : '';
  return `<button type="button" class="video" ${src} aria-label="${label}">
<picture>${source}
<img src="${ctx.root}${esc(v.thumb)}"${jpg ? ` srcset="${jpg}"${sizes}` : ''} alt="${alt}" width="960" height="540" decoding="async" fetchpriority="high"></picture>
<span class="play" aria-hidden="true">${ICONS.play}</span></button>
<noscript><a href="${fallback}">${label}</a></noscript>`;
}

function trackingHead() {
  const { gtmId, metaPixelId } = config.tracking;
  let h = '';
  if (gtmId) h += `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${esc(gtmId)}');</script>\n`;
  if (metaPixelId) h += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${esc(metaPixelId)}');fbq('track','PageView');</script>\n`;
  return h;
}

export function pagesList(single = SINGLE) {
  if (single && !config.markets.includes(single)) throw new Error(`Unknown MARKET "${single}" — use one of: ${config.markets.join(', ')}`);
  return (single ? [single] : config.markets).map(loadMarket).flatMap((m) => {
    if (single) m.path = '';
    return m.languages.map((lang) => ({ market: m, lang, out: pageDir(m, lang) + 'index.html' }));
  });
}

export function renderPage({ market, lang, out }) {
  const vars = buildVars(market);
  const root = relRoot(out);
  const marketText = market.i18n[lang] || {};
  const values = { ...vars, lang, market: market.code };
  const BEFORE = new Set(['header', 'promo-bar']);
  const AFTER = new Set(['footer', 'sticky-bar', 'popup']);
  const before = [], mid = [], after = [];
  for (const name of config.sections) {
    const dir = `sections/${name}`;
    const text = merge(sectionText(name, lang), marketText[name]);
    const html = render(readText(`${dir}/section.html`), { market, lang, vars, root, dir, text, values }, `${dir} (${lang})`);
    if (BEFORE.has(name)) before.push(html);
    else if (AFTER.has(name)) after.push(html);
    else mid.push(html);
  }
  const headerI18n = merge(sectionText('header', lang), marketText.header);
  const skip = textToAttr(headerI18n.skip, vars, 'header.skip');
  const meta = merge(readJson(`sections/header/i18n/${lang}.json`).meta, marketText.meta);
  const title = textToAttr(meta.title, vars, 'meta.title');
  const description = textToAttr(meta.description, vars, 'meta.description');
  const runtime = {
    lang, market: market.code, popup: config.popup,
    promo: config.promo.enabled ? config.promo : null,
    tracking: trackingEnabled()
  };
  const canonical = pageUrl(market, lang);
  const xDefault = pageUrl(market, market.languages[0]);
  const hreflang = canonical
    ? market.languages.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(pageUrl(market, l))}">`).join('\n')
      + `\n<link rel="alternate" hreflang="x-default" href="${esc(xDefault)}">`
    : '';
  const image = siteBase(market) ? `${siteBase(market)}/${market.video.thumb}` : `${root}${market.video.thumb}`;
  const preloadFont = FONT_PRELOAD[lang] || '';
  const locales = market.languages.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${OG_LOCALE[l] || l}">`).join('\n');
  return `<!doctype html>
<html lang="${lang}" dir="${RTL.has(lang) ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
${hreflang}
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="960">
<meta property="og:image:height" content="540">
<meta property="og:locale" content="${OG_LOCALE[lang] || lang}">
${locales}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="#0C0C0C">
<link rel="icon" href="${root}assets/logo.png">
${preloadFont ? `<link rel="preload" href="${root}${esc(preloadFont)}" as="font" type="font/woff2" crossorigin>` : ''}
<link rel="stylesheet" href="${root}assets/site.css">
${trackingHead()}</head>
<body>
<a class="skip-link" href="#content">${skip}</a>
${before.join('\n')}
<main id="content">
${mid.join('\n')}
</main>
${after.join('\n')}
<script type="application/json" id="wmt-config">${JSON.stringify(runtime).replace(/</g, '\\u003c')}</script>
<script src="${root}assets/site.js" defer></script>
</body>
</html>
`;
}

export function renderIndex(pages) {
  const markets = config.markets.map(loadMarket);
  const links = markets.map((m) => {
    const h = sectionText('header', m.languages[0]).meta;
    return `<a class="choose" href="${m.path}/" lang="${m.languages[0]}">${LANG_NAME[m.languages[0]]} <span>/ English</span></a>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>WeMasterTrade</title><link rel="icon" href="assets/logo.png">
<link rel="stylesheet" href="assets/site.css"></head>
<body class="chooser"><main><img src="assets/logo.png" alt="WeMasterTrade" width="128" height="60"><div class="choose-list">${links}</div></main></body></html>`;
}

function bundle(ext, first) {
  const parts = [];
  if (ext === 'css') parts.push(readText('core/fonts.css'));
  parts.push(readText(first));
  for (const name of config.sections) if (exists(`sections/${name}/section.${ext}`)) parts.push(`/* ---- sections/${name} ---- */\n` + readText(`sections/${name}/section.${ext}`));
  for (const p of config.offerPackages) if (exists(`packages/${p}/card.${ext}`)) parts.push(`/* ---- packages/${p} ---- */\n` + readText(`packages/${p}/card.${ext}`));
  return parts.join('\n\n');
}

function copyDir(from, to) {
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) {
    const s = join(from, f), d = join(to, f);
    if (statSync(s).isDirectory()) copyDir(s, d); else copyFileSync(s, d);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(DIST)) rmSync(DIST, { recursive: true });
  const pages = pagesList();
  for (const page of pages) {
    const file = join(DIST, page.out);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, renderPage(page));
    console.log('built', page.out);
  }
  if (!SINGLE) writeFileSync(join(DIST, 'index.html'), renderIndex(pages));
  copyDir(join(ROOT, 'assets'), join(DIST, 'assets'));
  if (SINGLE) { // a single-market site doesn't ship the other markets' videos
    for (const id of config.markets.filter((x) => x !== SINGLE)) {
      const v = loadMarket(id).video;
      const files = [v.file, v.thumb].filter(Boolean).flatMap(imageVariants);
      for (const f of files) if (existsSync(join(DIST, f))) rmSync(join(DIST, f));
    }
  }
  writeFileSync(join(DIST, 'assets/site.css'), bundle('css', 'core/base.css'));
  writeFileSync(join(DIST, 'assets/site.js'), bundle('js', 'core/app.js'));
  writeFileSync(join(DIST, '_headers'), securityHeaders());
  writeSeoFiles(pages);
  assertSelfHostedFonts();
  console.log(`done → dist/${SINGLE ? ` (single site: ${SINGLE})` : ''}`);
}

// assets/fonts is copied with the rest of assets/ for every market build.
// Fail the build if those woff2 files did not land in dist, or if a Google Fonts host snuck back in.
function assertSelfHostedFonts() {
  const fontDir = join(DIST, 'assets/fonts');
  const fonts = existsSync(fontDir) ? readdirSync(fontDir).filter((f) => f.endsWith('.woff2')) : [];
  if (!fonts.length) throw new Error('Self-hosted fonts were not copied to dist/assets/fonts');
  const css = readFileSync(join(DIST, 'assets/site.css'), 'utf8');
  for (const m of css.matchAll(/url\(["']?fonts\/([^"')]+)/g)) {
    if (!existsSync(join(fontDir, m[1]))) throw new Error(`site.css references missing font ${m[1]}`);
  }
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if ((/\.(html|css)$/.test(f) || f === '_headers') && /fonts\.(googleapis|gstatic)\.com/.test(readFileSync(p, 'utf8'))) {
        throw new Error(`Google Fonts host still referenced in ${p}`);
      }
    }
  };
  walk(DIST);
  const bytes = fonts.reduce((n, f) => n + statSync(join(fontDir, f)).size, 0);
  console.log(`fonts → dist/assets/fonts (${fonts.length} woff2, ${bytes} bytes)`);
}
