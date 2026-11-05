import { test, expect } from '@playwright/test';

/*
 * Telefon genişliğinde hiçbir yazı kutusuna sığmazlık yapmamalı. Almanca en
 * uzun kelimeleri, Türkçe uzun ekleri getiriyor; ikisi birlikte taşmaların
 * çoğunu yakalıyor. Bulduğu ilk hata: Ton Maskesi'nde çalma biçimi karoları
 * iki sütunlu telefon düzeninde adı yan karoya taşırıyordu.
 */

test.use({
  launchOptions: {
    args: ['--mute-audio', '--disable-gpu'],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
});

test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium yeterli');

const ROUTES = [
  '/',
  '/frequency-finder',
  '/audiometer',
  '/tonal-masker?modType=am',
  '/tonal-masker?modType=cr',
  '/noise-generator',
  '/notched-noise',
  '/learn',
  '/about',
  '/feedback',
  '/disclaimer',
];

for (const lang of ['tr', 'de']) {
  for (const width of [360, 390]) {
    test(`telefonda taşma yok: ${lang} ${width}px`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript(l => {
        localStorage.setItem('hearwell-disclaimer-accepted', 'true');
        localStorage.setItem('audiometer-calibrated', 'true');
        localStorage.setItem('hearwell-language', l);
        localStorage.setItem('tinnitus-frequency', '6700');
        localStorage.setItem('hearing-ceiling', '6900');
      }, lang);

      const found: string[] = [];
      for (const route of ROUTES) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const issues = await page.evaluate(() => {
          const out: string[] = [];
          const vw = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > vw + 1)
            out.push('sayfa yatay kayıyor');
          const scrollable = (el: Element | null) => {
            for (let p = el; p; p = p.parentElement) {
              const s = getComputedStyle(p);
              if (
                /(auto|scroll)/.test(s.overflowX) &&
                p.scrollWidth > p.clientWidth
              )
                return true;
            }
            return false;
          };
          for (const el of document.querySelectorAll('body *')) {
            if (
              el.closest(
                '.spectrum-cols, svg, [aria-hidden="true"], textarea, input, select, table'
              )
            )
              continue;
            const text = [...el.childNodes]
              .filter(n => n.nodeType === 3)
              .map(n => (n.textContent || '').trim())
              .join(' ')
              .trim();
            if (!text) continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            if (
              el.scrollWidth > el.clientWidth + 1 &&
              getComputedStyle(el).display !== 'inline' &&
              !scrollable(el)
            ) {
              out.push(`sığmıyor: "${text.slice(0, 40)}"`);
              continue;
            }
            if (getComputedStyle(el).position === 'absolute') continue;
            let parent = el.parentElement;
            while (parent && getComputedStyle(parent).display === 'contents')
              parent = parent.parentElement;
            if (!parent) continue;
            const pr = parent.getBoundingClientRect();
            if (
              (r.right > pr.right + 2 || r.left < pr.left - 2) &&
              !scrollable(el)
            )
              out.push(`taşıyor: "${text.slice(0, 40)}"`);
            if (r.right > vw + 1 && !scrollable(el))
              out.push(`ekran dışında: "${text.slice(0, 40)}"`);
          }
          return [...new Set(out)];
        });
        found.push(...issues.map(i => `${route} ${i}`));
      }
      expect(found).toEqual([]);
    });
  }
}
