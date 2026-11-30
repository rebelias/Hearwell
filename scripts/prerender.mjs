/*
 * Prerender every route to static HTML after `vite build`.
 *
 * Why: the site is a single-page app. Without JavaScript every page was an
 * empty <div id="root">, so crawlers and AI agents that do not run scripts
 * saw no heading and no text. Each route is now drawn once in Node and
 * written as its own file (learn.html, tonal-masker.html, ...), which
 * Cloudflare Pages serves at /learn, /tonal-masker. Unknown paths get
 * 404.html with a real 404 status instead of the home page.
 *
 * The script also checks its own output and fails the build if a page comes
 * out empty, so a broken prerender can never be deployed silently.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { Window } from 'happy-dom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist/public');
const serverEntry = path.join(root, 'dist/server/entry-server.js');

// route, output file, minimum readable characters without JavaScript
export const ROUTES = [
  ['/', 'index.html', 500],
  ['/frequency-finder', 'frequency-finder.html', 200],
  ['/audiometer', 'audiometer.html', 200],
  ['/tonal-masker', 'tonal-masker.html', 200],
  ['/noise-generator', 'noise-generator.html', 200],
  ['/notched-noise', 'notched-noise.html', 200],
  ['/learn', 'learn.html', 500],
  ['/about', 'about.html', 500],
  ['/feedback', 'feedback.html', 150],
  ['/disclaimer', 'disclaimer.html', 500],
  ['/404', '404.html', 10],
];

// A browser-like environment for components that read window, document or
// localStorage while rendering. Effects never run here, so no audio starts.
const win = new Window({ url: 'https://hearwell.life/' });
for (const key of [
  'window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'location', 'history',
  'HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'MutationObserver',
  'getComputedStyle', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame',
]) {
  const value = key === 'window' ? win : win[key];
  if (value !== undefined) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
}

// React warns that useLayoutEffect does nothing on the server. That is
// expected here: effects run in the browser after the app starts.
const consoleError = console.error;
console.error = (msg, ...rest) => {
  if (typeof msg === 'string' && msg.includes('useLayoutEffect does nothing on the server')) return;
  consoleError(msg, ...rest);
};

const { render } = await import(pathToFileURL(serverEntry).href);
const template = readFileSync(path.join(outDir, 'index.html'), 'utf8');

// Tags the page's own SEO component writes; the template's generic copies
// are removed so every page carries exactly one, with its own values.
const PAGE_TAGS = [
  /\s*<title>[\s\S]*?<\/title>/,
  /\s*<meta name="(title|description|keywords)"[^>]*>/g,
  /\s*<link rel="canonical"[^>]*>/g,
  /\s*<meta property="og:(type|url|title|description|image|site_name|locale)"[^>]*>/g,
  /\s*<meta name="twitter:[a-z]+"[^>]*>/g,
];

const readableText = html =>
  html
    .replace(/<(script|style|head)[^>]*>[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// A plain summary for readers that do not run JavaScript (crawlers, AI
// agents). Visitors with JavaScript never see it: <noscript> is not rendered
// when scripts run, so the visible design is unchanged. It also lifts the
// homepage's text-to-markup ratio, which the decorative icons and styling
// classes otherwise keep low.
const HOME_SUMMARY = `
    <noscript>
      <section>
        <h2>About HearWell</h2>
        <p>HearWell is a free, open-source set of sound tools for people with tinnitus. Everything runs in your browser with the Web Audio API: there is no account, no server-side processing and no data collection. It is not a medical device and does not diagnose.</p>
        <p>Start with the Frequency Finder to match the pitch of your tinnitus. Tonal Masker and Notched Noise then use that pitch: Tonal Masker plays therapy sound around it, including coordinated reset, and Notched Noise removes a band around it from background noise. The Audiometer measures how quietly you hear eight frequencies from 250 to 10000 Hz, and the Noise Generator plays coloured noise with an equalizer.</p>
        <p>Playing sound requires JavaScript. A plain-text guide for AI agents is at <a href="/llms.txt">/llms.txt</a>.</p>
      </section>
    </noscript>`;

/** Readable characters per byte of <body> markup: the "content ratio" agents score */
const contentRatio = page => {
  const body = page.slice(page.indexOf('<body'));
  return readableText(page).length / Buffer.byteLength(body);
};

const problems = [];
for (const [route, file, minChars] of ROUTES) {
  // The router reads the simulated window's address; point it at this route
  win.happyDOM.setURL(`https://hearwell.life${route}`);
  const { html, head } = await render(route);
  let page = template;
  for (const re of PAGE_TAGS) page = page.replace(re, '');
  // The not-found page brings its own robots tag (noindex)
  if (file === '404.html') page = page.replace(/\s*<meta name="robots"[^>]*>/, '');
  page = page
    .replace('</head>', `    ${head}\n  </head>`)
    .replace(
      '<div id="root"></div>',
      `<div id="root">${html}</div>${route === '/' ? HOME_SUMMARY : ''}`
    );
  writeFileSync(path.join(outDir, file), page);

  const text = readableText(page);
  const h1 = (page.match(/<h1[\s>]/g) || []).length;
  const titles = (page.match(/<title[\s>]/g) || []).length;
  if (h1 !== 1) problems.push(`${file}: ${h1} h1 headings (expected 1)`);
  if (titles !== 1) problems.push(`${file}: ${titles} <title> tags (expected 1)`);
  if (text.length < minChars) problems.push(`${file}: ${text.length} readable characters (expected ${minChars}+)`);
  const ratio = contentRatio(page);
  if (route === '/' && ratio < 0.06) problems.push(`index.html: content ratio ${(ratio * 100).toFixed(1)}% (expected 6%+)`);
  console.log(
    `prerender ${route.padEnd(18)} -> ${file.padEnd(22)} ${String(text.length).padStart(5)} chars  ratio ${(ratio * 100).toFixed(1)}%`
  );
}

const llmsPath = path.join(outDir, 'llms.txt');
if (!existsSync(llmsPath)) problems.push('llms.txt is missing');
else if (!/^## When to use HearWell$/m.test(readFileSync(llmsPath, 'utf8'))) {
  problems.push('llms.txt has no "When to use HearWell" section');
}
const redirects = path.join(outDir, '_redirects');
if (existsSync(redirects) && /^\s*\/\*\s+\/index\.html\s+200/m.test(readFileSync(redirects, 'utf8'))) {
  problems.push('_redirects still sends every unknown path to index.html with status 200');
}

if (problems.length) {
  console.error('\nPrerender check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('prerender check passed');
