import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/*
 * The built site, served the way Cloudflare Pages serves it: an exact file,
 * then "<path>.html", then "<path>/index.html", otherwise 404.html with a 404
 * status (there is no catch-all rewrite any more). Requires `npm run build`.
 */

test.use({
  launchOptions: {
    args: ['--mute-audio', '--disable-gpu'],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
});

const DIST = path.resolve('dist/public');
const built = existsSync(path.join(DIST, 'learn.html'));
test.skip(!built, 'run `npm run build` first');
test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium yeterli');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

let server: Server;
let base = '';

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    const candidates = [
      pathname,
      `${pathname}.html`,
      path.posix.join(pathname, 'index.html'),
    ];
    for (const c of candidates) {
      const f = path.join(DIST, c);
      if (f.startsWith(DIST) && existsSync(f) && statSync(f).isFile()) {
        res.writeHead(200, {
          'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream',
        });
        res.end(readFileSync(f));
        return;
      }
    }
    res.writeHead(404, { 'Content-Type': TYPES['.html'] });
    res.end(readFileSync(path.join(DIST, '404.html')));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});
test.afterAll(() => new Promise<void>(r => server.close(() => r())));

const ROUTES: [string, RegExp, number][] = [
  ['/', /HearWell/, 500],
  ['/frequency-finder', /Frequency Finder/, 200],
  ['/audiometer', /Audiometer/, 200],
  ['/tonal-masker', /Tonal Masker/, 200],
  ['/noise-generator', /Noise Generator/, 200],
  ['/notched-noise', /Notched Noise/, 200],
  ['/learn', /Hearing/, 500],
  ['/about', /About/, 500],
  ['/feedback', /./, 150],
  ['/disclaimer', /Disclaimer/i, 500],
];

const readable = (html: string) =>
  html
    .replace(/<(script|style|head)[^>]*>[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

test('her sayfa JavaScript olmadan başlık, tek H1 ve metinle geliyor', async ({
  request,
}) => {
  for (const [route, h1, min] of ROUTES) {
    const res = await request.get(base + route);
    expect(res.status(), route).toBe(200);
    const html = await res.text();
    const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map(m =>
      readable(m[1])
    );
    expect(h1s, route).toHaveLength(1);
    expect(h1s[0], route).toMatch(h1);
    expect(readable(html).length, route).toBeGreaterThanOrEqual(min);
    expect(html.match(/<title[\s>]/g), route).toHaveLength(1);
    expect(html, route).toContain(
      `rel="canonical" href="https://hearwell.life${route === '/' ? '/' : route}"`
    );
    // Dil sürümleri: İngilizce sade adreste, diğerleri ?lang= ile
    const plain = `https://hearwell.life${route}`;
    expect(html, route).toMatch(
      new RegExp(`hrefLang="en" href="${plain}"`, 'i')
    );
    expect(html, route).toMatch(
      new RegExp(`hrefLang="tr" href="${plain}\\?lang=tr"`, 'i')
    );
    // Üçüncü taraf yok: yazı tipleri sitenin kendisinden, analitik izni yok
    expect(html, route).not.toMatch(
      /fonts\.googleapis|fonts\.gstatic|cloudflareinsights/
    );
    // Başlık ve açıklama sayfanın içi kadar temkinli
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head, route).not.toMatch(
      /professional|neuromodulation|therap|relief|treatment|14 modes|stereo width/i
    );
    if (route === '/') {
      // Ajanların ölçtüğü içerik oranı: okunabilir metin / <body> işaretlemesi
      const body = html.slice(html.indexOf('<body'));
      expect(
        readable(html).length / Buffer.byteLength(body)
      ).toBeGreaterThanOrEqual(0.05);
      expect(html).toMatch(
        /<noscript>[\s\S]*About HearWell[\s\S]*\/llms\.txt[\s\S]*<\/noscript>/
      );
    }
  }
});

test('olmayan adres ve olmayan dosya gerçek 404 dönüyor', async ({
  request,
}) => {
  const page = await request.get(base + '/boyle-bir-sayfa-yok');
  expect(page.status()).toBe(404);
  const html = await page.text();
  expect(html).toContain('This page does not exist');
  expect(html).toMatch(/name="robots" content="noindex"/);

  const asset = await request.get(base + '/assets/index-eskidosya.js');
  expect(asset.status()).toBe(404); // eskiden ana sayfa 200 dönüyordu
  expect((await request.get(base + '/openapi.json')).status()).toBe(404);
  // Deney sayfaları yayına girmiyor (lab/ klasöründe duruyorlar)
  for (const lab of [
    '/therapy-reach-test',
    '/therapy-reach-test.html',
    '/neuromod-lab.html',
    '/noise-check.html',
    '/reach-test.html',
    '/modulation-lab.html',
  ]) {
    expect((await request.get(base + lab)).status(), lab).toBe(404);
  }
});

test('llms.txt standarda uyuyor ve bağlantıları gerçek sayfalara gidiyor', async ({
  request,
}) => {
  const res = await request.get(base + '/llms.txt');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('text/plain');
  const txt = await res.text();
  const lines = txt.split('\n');
  expect(lines[0]).toBe('# HearWell'); // tek H1, ilk satır
  expect(lines.find(l => l.trim())).toBe('# HearWell');
  expect(txt).toMatch(/\n> .+/); // özet alıntı bloğu
  expect(txt.match(/^# /gm)).toHaveLength(1);
  expect(txt).toMatch(/^## When to use HearWell$/m);
  expect(txt).toMatch(/tonal-masker\?freq=\d+/); // aracı belli bir perdeyle açma örneği
  expect(txt).toMatch(/Do not use HearWell to diagnose/);
  const links = [...txt.matchAll(/\]\((https:\/\/hearwell\.life[^)]*)\)/g)].map(
    m => new URL(m[1]).pathname
  );
  expect(links.length).toBeGreaterThanOrEqual(9);
  for (const p of links) {
    const r = await request.get(base + p);
    expect(r.status(), `llms.txt bağlantısı ${p}`).toBe(200);
  }
});

test('?lang= adresi o dilde açılıyor ve asıl adres o sürümü gösteriyor', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ locale: 'en-US' });
  await ctx.addInitScript(() =>
    localStorage.setItem('hearwell-disclaimer-accepted', 'true')
  );
  const page = await ctx.newPage();
  await page.goto(base + '/tonal-masker?lang=de', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Ton-Maskierer/i
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://hearwell.life/tonal-masker?lang=de'
  );
  await expect(page.locator('link[hreflang="en"]')).toHaveAttribute(
    'href',
    'https://hearwell.life/tonal-masker'
  );
  await expect(page).toHaveTitle(/^Ton-Maskierer - .* \| HearWell$/);
  await ctx.close();
});

test('JavaScript kapalıyken içerik görünür', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(base + '/tonal-masker');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Tonal Masker/
  );
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // JavaScript'siz okuyucuya ana sayfada kısa özet
  await page.goto(base + '/');
  await expect(
    page.getByRole('heading', { name: 'About HearWell' })
  ).toBeVisible();
  await ctx.close();
});

test('JavaScript açıkken uygulama hazır metnin yerine sorunsuz geçiyor', async ({
  browser,
}) => {
  for (const lang of ['en', 'tr']) {
    const ctx = await browser.newContext();
    await ctx.addInitScript(l => {
      localStorage.setItem('hearwell-language', l);
      localStorage.setItem('hearwell-disclaimer-accepted', 'true');
      localStorage.setItem('audiometer-calibrated', 'true');
    }, lang);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));

    // Uygulama dosyasını geciktir: hazır metin çizildiği halde uygulama henüz
    // başlamamışken sayfanın ne gösterdiğini ölçmek için
    await page.route('**/assets/*.js', async route => {
      await new Promise(r => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto(base + '/tonal-masker', { waitUntil: 'commit' });
    await page.waitForFunction(
      () => (document.getElementById('root')?.children.length ?? 0) > 0
    );
    const beforeApp = await page.evaluate(
      () => getComputedStyle(document.getElementById('root')!).visibility
    );
    // Türkçe ziyaretçi İngilizce hazır metni görmez; İngilizce ziyaretçi hemen görür
    expect(beforeApp).toBe(lang === 'tr' ? 'hidden' : 'visible');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      lang === 'tr' ? /Ton Maskesi/i : /Tonal Masker/i
    );
    expect(
      await page.evaluate(
        () => getComputedStyle(document.getElementById('root')!).visibility
      )
    ).toBe('visible');
    await expect(page.getByTestId('button-play-pause')).toBeVisible();
    // JavaScript açık ziyaretçi botlar için yazılan özeti görmez
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'About HearWell' })
    ).toHaveCount(0);
    expect(errors.filter(e => !/favicon|manifest/i.test(e))).toEqual([]);
    await ctx.close();
  }
});
