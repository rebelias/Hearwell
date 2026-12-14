/* eslint-disable @typescript-eslint/no-explicit-any -- tarayıcıdaki ses düğümlerine test kancası takılıyor */
import { readFileSync } from 'fs';
import { test, expect, type Page } from '@playwright/test';

/*
 * Her özelliğin işlev testi. Ekranın açılmasına değil, doğru sesin çıkıp
 * çıkmadığına bakar: ses motorunda oluşturulan her düğüm kaydedilir, sesin
 * çıkışa giden yolu izlenir ve frekans, kulak, seviye, filtreler doğrudan
 * okunur. Tarayıcı sessiz çalışır. Geri bildirim formu gerçek servise gitmez.
 */

test.use({
  launchOptions: {
    args: [
      '--mute-audio',
      '--disable-gpu',
      '--autoplay-policy=no-user-gesture-required',
    ],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
});

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'ses motoru kancaları Chromium için'
);

type Storage = Record<string, string | null>;

async function open(page: Page, path: string, storage: Storage = {}) {
  await page.addInitScript(storage => {
    // Yalnızca ilk yüklemede yaz: yenilemeden sonra kalıcılık test edilebilsin
    if (!sessionStorage.getItem('__seeded')) {
      localStorage.setItem('hearwell-disclaimer-accepted', 'true');
      localStorage.setItem('audiometer-calibrated', 'true');
      localStorage.setItem('hearwell-language', 'en');
      for (const [k, v] of Object.entries(storage)) {
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      }
      sessionStorage.setItem('__seeded', '1');
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    w.__nodes = [];
    const wrap = (name: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const proto = BaseAudioContext.prototype as any;
      const orig = proto[name];
      proto[name] = function (...a: unknown[]) {
        const n = orig.apply(this, a);
        w.__nodes.push({ kind: name, node: n });
        return n;
      };
    };
    [
      'createOscillator',
      'createGain',
      'createStereoPanner',
      'createBiquadFilter',
      'createBufferSource',
      'createConstantSource',
    ].forEach(wrap);

    for (const C of [OscillatorNode, AudioBufferSourceNode]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const p = C.prototype as any;
      const start = p.start;
      p.start = function (when?: number, ...rest: unknown[]) {
        this.__startAt = when ?? this.context.currentTime;
        this.__started = true;
        this.addEventListener('ended', () => (this.__ended = true));
        return start.call(this, when, ...rest);
      };
      const stop = p.stop;
      p.stop = function (when?: number) {
        this.__stopAt = when ?? this.context.currentTime;
        return stop.call(this, when);
      };
    }
    const connect = AudioNode.prototype.connect;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (AudioNode.prototype as any).connect = function (d: any, ...r: unknown[]) {
      (this.__out ||= []).push(d);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (connect as any).call(this, d, ...r);
    };

    // Bir kaynaktan çıkışa giden yoldaki kazanç, kulak ve filtreler
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    w.__path = (src: any) => {
      let gain = 1;
      let pan: number | null = null;
      const filters: { type: string; f: number; q: number; g: number }[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let n: any = src;
      const seen = new Set();
      while (n && n.__out && n.__out.length && !seen.has(n)) {
        seen.add(n);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const next = n.__out.find((x: any) => x instanceof AudioNode) as any;
        if (!next) break;
        if (next instanceof GainNode) gain *= next.gain.value;
        if (next instanceof StereoPannerNode) pan = next.pan.value;
        if (next instanceof BiquadFilterNode)
          filters.push({
            type: next.type,
            f: next.frequency.value,
            q: next.Q.value,
            g: next.gain.value,
          });
        if (next instanceof AudioDestinationNode) break;
        n = next;
      }
      return { gain, pan, filters };
    };
    w.__sources = (kind: 'osc' | 'buf') =>
      w.__nodes
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((x: any) =>
          kind === 'osc'
            ? x.kind === 'createOscillator'
            : x.kind === 'createBufferSource'
        )
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((x: any) => x.node)
        // İndirme dosyası çevrimdışı oluşturulur; onlar çalan ses değil
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter(
          (n: any) => n.__started && !(n.context instanceof OfflineAudioContext)
        )
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((n: any) => ({
          type: n.type,
          freq: n.frequency ? n.frequency.value : null,
          startAt: n.__startAt,
          stopAt: n.__stopAt ?? null,
          ended: !!n.__ended,
          now: n.context.currentTime,
          ...w.__path(n),
        }));
  }, storage);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(path);
  return errors;
}

type Src = {
  type: string;
  freq: number | null;
  startAt: number;
  stopAt: number | null;
  ended: boolean;
  now: number;
  gain: number;
  pan: number | null;
  filters: { type: string; f: number; q: number; g: number }[];
};
const sources = (page: Page, kind: 'osc' | 'buf') =>
  page.evaluate(
    k =>
      (window as unknown as { __sources: (k: string) => Src[] }).__sources(k),
    kind
  );
/** Şu an çalan (başlamış, bitmemiş) kaynaklar */
const live = async (page: Page, kind: 'osc' | 'buf') =>
  (await sources(page, kind)).filter(
    s => !s.ended && (s.stopAt === null || s.stopAt > s.now)
  );

async function slideTo(page: Page, testId: string, target: number) {
  const thumb = page.getByTestId(testId).getByRole('slider');
  await thumb.focus();
  for (let i = 0; i < 400; i++) {
    const v = Number(await thumb.getAttribute('aria-valuenow'));
    if (Math.abs(v - target) < 1e-9) return;
    await page.keyboard.press(v < target ? 'ArrowRight' : 'ArrowLeft');
  }
}

/* ================= genel ================= */

test.describe('site geneli', () => {
  const ROUTES = [
    '/',
    '/frequency-finder',
    '/audiometer',
    '/tonal-masker',
    '/noise-generator',
    '/notched-noise',
    '/learn',
    '/about',
    '/feedback',
    '/disclaimer',
  ];
  const LANGS = ['en', 'tr', 'de', 'es', 'fr', 'pt', 'zh', 'ja', 'hi'];

  for (const lang of LANGS) {
    test(`çeviri eksiği yok: ${lang}`, async ({ page }) => {
      const errors = await open(page, '/', { 'hearwell-language': lang });
      const missing: string[] = [];
      for (const r of ROUTES) {
        await page.goto(r);
        await page.waitForLoadState('networkidle');
        const text = await page.evaluate(() => document.body.innerText);
        // Çevrilmemiş anahtar metin olarak görünür: "tabSymptoms", "learn:title"
        for (const m of text.matchAll(
          /\b([a-z]+:[a-zA-Z.]+|[a-z]+[A-Z][a-zA-Z]{2,})\b/g
        )) {
          missing.push(`${r} ${m[0]}`);
        }
      }
      expect(missing, 'görünen çeviri anahtarları').toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('tema seçimi yenilemeden sonra da kalıyor', async ({ page }) => {
    await open(page, '/');
    await page.getByTestId('button-theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('ana sayfa: araç kartları, başla düğmesi ve adım bağlantıları', async ({
    page,
  }) => {
    await open(page, '/');
    for (const [key, path] of [
      ['frequencyFinder', '/frequency-finder'],
      ['audiometer', '/audiometer'],
      ['tonalMasker', '/tonal-masker'],
      ['noiseGenerator', '/noise-generator'],
      ['notchedNoise', '/notched-noise'],
    ]) {
      await page.goto('/');
      await page.getByTestId(`link-tool-${key}`).click();
      await expect(page).toHaveURL(new RegExp(path));
    }
    await page.goto('/');
    await page.getByTestId('button-get-started').click();
    await expect(page).toHaveURL(/frequency-finder/);
    await page.goto('/');
    await page.getByTestId('button-learn-more').click();
    await expect(page.locator('#tools')).toBeInViewport();
  });

  test('ilk ziyarette uyarı penceresi çıkıyor ve kabul ediliyor', async ({
    page,
  }) => {
    await open(page, '/', {
      'hearwell-disclaimer-accepted': null,
      'audiometer-calibrated': null,
    });
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /understand|accept/i }).click();
    expect(
      await page.evaluate(() =>
        localStorage.getItem('hearwell-disclaimer-accepted')
      )
    ).toBe('true');
    // Kalibrasyon ana sayfada sorulmuyor: yalnız Odyometre kullanıyor
    await page.waitForTimeout(300);
    await expect(page.getByTestId('button-calibration-skip')).toHaveCount(0);
    await page
      .getByRole('link', { name: /audiometer/i })
      .first()
      .click();
    await expect(page.getByTestId('button-calibration-skip')).toBeVisible();
    await page.getByTestId('button-calibration-skip').click();
    await expect(page.getByTestId('button-calibration-skip')).toBeHidden();
  });

  test('Odyometre ilk ziyaret: önce uyarı, sonra kalibrasyon, seçilen dilde', async ({
    page,
  }) => {
    await open(page, '/audiometer', {
      'hearwell-disclaimer-accepted': null,
      'audiometer-calibrated': null,
      'hearwell-language': 'tr',
    });
    // İki pencere üst üste açılmıyor
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByTestId('button-calibration-skip')).toHaveCount(0);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Anladım ve Kabul/ })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toContainText('Kulaklığını ayarla');
    await expect(page.getByTestId('button-calibration-play')).toHaveText(
      'Tonu çal'
    );
    await expect(page.getByTestId('button-calibration-save')).toHaveText(
      'Kaydet ve devam et'
    );
    await expect(dialog).not.toContainText(/Calibrate|Skip|Volume/);
  });

  test('telefon menüsü açılıyor ve gezinti çalışıyor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, '/');
    await page.getByTestId('button-menu').click();
    await page.getByTestId('link-mobile-learn').click();
    await expect(page).toHaveURL(/learn/);
  });

  test('bulunamayan sayfa', async ({ page }) => {
    await open(page, '/olmayan-sayfa');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('link', { name: /home/i }).last().click();
    await expect(page).toHaveURL(/\/$/);
  });
});

/* ================= Frekans Bulucu ================= */

test.describe('Frekans Bulucu', () => {
  test('çalma, perde, ince ayar, ses rengi, kulak, ses, kaydetme', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = await open(page, '/frequency-finder', {
      'tinnitus-frequency': '6700',
      'frequency-finder-volume': null,
    });

    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    let osc = (await live(page, 'osc')).at(-1)!;
    expect(osc.freq).toBe(6700);
    expect(osc.type).toBe('sine');
    expect(osc.pan).toBe(0);
    expect(osc.gain).toBeCloseTo(0.2, 2); // varsayılan %20

    await page.getByTestId('input-frequency').fill('7000');
    await page.waitForTimeout(200);
    expect((await live(page, 'osc')).at(-1)!.freq).toBe(7000);

    await page.getByTestId('button-fine-50').click();
    await page.getByTestId('button-fine--10').click();
    await page.waitForTimeout(200);
    expect((await live(page, 'osc')).at(-1)!.freq).toBe(7040);

    await page.getByTestId('button-waveform-square').click();
    await page.waitForTimeout(300);
    expect((await live(page, 'osc')).at(-1)!.type).toBe('square');

    await page.getByTestId('button-ear-right').click();
    await page.waitForTimeout(200);
    expect((await live(page, 'osc')).at(-1)!.pan).toBe(1);

    await slideTo(page, 'slider-volume', 30);
    await page.waitForTimeout(200);
    osc = (await live(page, 'osc')).at(-1)!;
    expect(osc.gain).toBeCloseTo(0.3, 2);
    expect(
      await page.evaluate(() => localStorage.getItem('frequency-finder-volume'))
    ).toBe('30');

    await page.getByTestId('button-save-pitch').click();
    expect(
      await page.evaluate(() => localStorage.getItem('tinnitus-frequency'))
    ).toBe('7040');
    await page.getByTestId('button-share').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      'freq=7040'
    );

    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    expect(await live(page, 'osc')).toHaveLength(0);

    await page
      .getByRole('link', { name: /tonal masker/i })
      .last()
      .click();
    await expect(page).toHaveURL(/tonal-masker/);
    expect(errors).toEqual([]);
  });
});

/* ================= Ton Maskesi ================= */

test.describe('Ton Maskesi', () => {
  test('dalgalanan ses: taşıyıcı perdede, dalgalanma hızı ayarla değişiyor', async ({
    page,
  }) => {
    const errors = await open(page, '/tonal-masker?modType=am', {
      'tinnitus-frequency': '6700',
      'tonal-masker-volume': '8',
    });
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(400);
    const oscs = await live(page, 'osc');
    expect(oscs.some(o => o.freq === 6700)).toBe(true);
    expect(oscs.some(o => Math.abs((o.freq ?? 0) - 1) < 1e-6)).toBe(true); // 1 Hz dalgalanma

    await slideTo(page, 'slider-modulation-rate', 2);
    await page.waitForTimeout(300);
    expect(
      (await live(page, 'osc')).some(o => Math.abs((o.freq ?? 0) - 2) < 1e-6)
    ).toBe(true);

    // Band: perdenin sütunu çalarken nabız atıyor
    expect(
      await page
        .locator('[data-testid=tonal-band] .spectrum-col[data-state=pulse]')
        .count()
    ).toBe(1);

    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    expect(await live(page, 'osc')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  test('koordineli sıfırlama: doğru tonlar, süre, boşluk, dinlenme, tavan, kulak', async ({
    page,
  }) => {
    const errors = await open(page, '/tonal-masker?modType=cr', {
      'tinnitus-frequency': '6700',
      'hearing-ceiling': '6900',
      'tonal-masker-volume': '8',
    });
    const expected = await page.evaluate(async () => {
      const m = await import('/src/hooks/useTonalMasker.ts');
      return {
        withCeiling: m.generateCRFrequencies(6700, 25, 6900),
        noCeiling: m.generateCRFrequencies(6700, 25, 0),
      };
    });
    await expect(page.getByTestId('text-cr-tones')).toContainText(
      expected.withCeiling.join(' · ')
    );

    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(4500);
    const tones = (await sources(page, 'osc')).sort(
      (a, b) => a.startAt - b.startAt
    );
    const freqs = [...new Set(tones.map(t => t.freq))].sort((a, b) => a! - b!);
    expect(freqs).toEqual(expected.withCeiling);
    // Her ton 200 ms
    for (const t of tones.slice(0, 8))
      expect(t.stopAt! - t.startAt).toBeCloseTo(0.21, 2);
    // Tonlar arası 250 ms (200 ton + 50 boşluk); 12 tondan sonra 2 turluk sessizlik
    const gaps = tones
      .slice(1, 14)
      .map((t, i) => +(t.startAt - tones[i].startAt).toFixed(3));
    expect(gaps.slice(0, 11).every(g => Math.abs(g - 0.25) < 0.002)).toBe(true);
    expect(gaps[11]).toBeCloseTo(0.25 + 2 * 4 * 0.25, 2);
    // Her turda dört tonun dördü de bir kez
    expect(new Set(tones.slice(0, 4).map(t => t.freq)).size).toBe(4);
    // Kulak: ikisi
    expect(tones.every(t => t.pan === 0)).toBe(true);
    // Sütunlardan biri çalan tonla yanıyor ya da dinlenmede hiçbiri
    expect(
      await page
        .locator(
          '[data-testid=tonal-band] .spectrum-col[data-state=tone], [data-testid=tonal-band] .spectrum-col[data-state=lit]'
        )
        .count()
    ).toBe(4);

    // Sağ kulak: yeni tonlar sağa gidiyor
    await page.getByTestId('button-ear-right').click();
    await page.waitForTimeout(2200);
    const after = (await sources(page, 'osc')).filter(
      t => t.startAt > tones.at(-1)!.startAt + 0.01 && t.freq! > 1000
    );
    expect(after.length).toBeGreaterThan(0);
    expect(after.every(t => t.pan === 1)).toBe(true);

    // Tavanı kaldır: tonlar perdenin iki yanına yayılıyor
    await page.getByTestId('input-cr-ceiling').fill('');
    await expect(page.getByTestId('text-cr-tones')).toContainText(
      expected.noCeiling.join(' · ')
    );
    expect(
      await page.evaluate(() => localStorage.getItem('hearing-ceiling'))
    ).toBeNull();

    // Durdur: kuyruktaki tonların hepsi iptal
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    expect(await live(page, 'osc')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  test('dinlenme kapalıyken kesintisiz, ses kaydı, arka plan sesi', async ({
    page,
  }) => {
    await open(page, '/tonal-masker?modType=cr', {
      'tinnitus-frequency': '4000',
      'hearing-ceiling': null,
      'tonal-masker-volume': '12',
    });
    await page.getByTestId('button-cr-rest-off').click();
    await page.getByRole('radio', { name: /white noise/i }).click();
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(4200);
    const tones = (await sources(page, 'osc')).sort(
      (a, b) => a.startAt - b.startAt
    );
    const gaps = tones.slice(1, 16).map((t, i) => t.startAt - tones[i].startAt);
    expect(gaps.every(g => Math.abs(g - 0.25) < 0.002)).toBe(true);
    expect((await live(page, 'buf')).length).toBeGreaterThan(0); // arka plan gürültüsü
    await slideTo(page, 'slider-volume', 15);
    expect(
      await page.evaluate(() => localStorage.getItem('tonal-masker-volume'))
    ).toBe('15');
    await page.getByTestId('button-play-pause').click();
  });
});

/* ================= Gürültü Üretici ================= */

test.describe('Gürültü Üretici', () => {
  test('çalma, renk, ekolayzer sütunları, ses, indirme', async ({ page }) => {
    const errors = await open(page, '/noise-generator', {
      'noise-generator-volume': null,
    });
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(400);
    let src = (await live(page, 'buf')).at(-1)!;
    const peaking = src.filters.filter(f => f.type === 'peaking');
    expect(peaking.map(f => f.f)).toEqual([
      32, 64, 125, 250, 500, 1000, 2000, 4000,
    ]);
    expect(peaking.every(f => f.g === 0)).toBe(true);
    expect(src.gain).toBeCloseTo(0.3 * 0.3, 3); // varsayılan %30

    await page.getByTestId('button-preset-pink').click();
    await page.waitForTimeout(400);
    src = (await live(page, 'buf')).at(-1)!;
    const pink = [70, 65, 60, 55, 50, 45, 40, 35].map(v => (v - 50) * 0.4);
    src.filters
      .filter(f => f.type === 'peaking')
      .forEach((f, i) => expect(f.g).toBeCloseTo(pink[i], 1));

    await page.getByTestId('slider-eq-4k').getByRole('slider').focus();
    await page.keyboard.press('PageUp');
    await page.waitForTimeout(200);
    src = (await live(page, 'buf')).at(-1)!;
    expect(
      src.filters.filter(f => f.type === 'peaking').at(-1)!.g
    ).toBeGreaterThan(pink[7]);
    await expect(page.getByTestId('noise-band')).toContainText(/custom/i);

    await slideTo(page, 'slider-volume', 50);
    await page.waitForTimeout(200);
    expect((await live(page, 'buf')).at(-1)!.gain).toBeCloseTo(0.5 * 0.3, 2);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('button-download').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^noise-.*\.wav$/);

    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    expect(await live(page, 'buf')).toHaveLength(0);
    expect(errors).toEqual([]);
  });
});

/* ================= Çentikli Gürültü ================= */

test.describe('Çentikli Gürültü', () => {
  test('çentik kayıtlı perdede, gerçekten kısıyor, genişlik ve kulak çalışıyor', async ({
    page,
  }) => {
    const errors = await open(page, '/notched-noise', {
      'tinnitus-frequency': '6700',
      'notched-noise-width': null,
      'notched-noise-ear': null,
    });
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(400);
    let src = (await live(page, 'buf')).at(-1)!;
    const notches = src.filters.filter(f => f.type === 'notch');
    expect(notches).toHaveLength(4);
    const center = Math.exp(notches.reduce((a, f) => a + Math.log(f.f), 0) / 4);
    expect(Math.abs(center - 6700)).toBeLessThan(5);
    expect(src.pan).toBe(0);

    // Canlı filtrelerin gerçek frekans tepkisi
    const response = async () =>
      page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window as any;
        const fs: BiquadFilterNode[] = w.__nodes
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .filter(
            (x: any) =>
              x.kind === 'createBiquadFilter' && x.node.type === 'notch'
          )
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((x: any) => x.node)
          .slice(-4);
        const probe = new Float32Array([3350, 4740, 6700, 9475, 13400]);
        const tot = new Float32Array(probe.length).fill(1);
        for (const f of fs) {
          const m = new Float32Array(probe.length);
          f.getFrequencyResponse(probe, m, new Float32Array(probe.length));
          m.forEach((v, i) => (tot[i] *= v));
        }
        return Array.from(tot).map(v => 20 * Math.log10(v));
      });
    let db = await response();
    expect(db[2]).toBeLessThan(-30); // perdede derin
    expect(db[1]).toBeLessThan(-15); // dilimin kenarında
    expect(db[3]).toBeLessThan(-15);
    expect(db[0]).toBeGreaterThan(-6); // bir oktav dışında az
    expect(db[4]).toBeGreaterThan(-6);

    await slideTo(page, 'slider-notch-width', 2);
    await page.waitForTimeout(200);
    db = await response();
    expect(db[0]).toBeLessThan(-10); // daha geniş çentik bir oktav uzağı da kısıyor
    expect(
      await page.evaluate(() => localStorage.getItem('notched-noise-width'))
    ).toBe('2');

    await page.getByTestId('button-ear-right').click();
    await page.waitForTimeout(200);
    src = (await live(page, 'buf')).at(-1)!;
    expect(src.pan).toBe(1);

    await page.getByTestId('button-color-pink').click();
    await page.waitForTimeout(300);
    expect((await live(page, 'buf')).length).toBeGreaterThan(0);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('button-download').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/notched-noise-6700hz/);

    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    expect(await live(page, 'buf')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  test('perde yokken uyarı çıkıyor ve çentik devre dışı', async ({ page }) => {
    await open(page, '/notched-noise', { 'tinnitus-frequency': null });
    await expect(
      page.getByRole('link', { name: /frequency finder/i }).last()
    ).toBeVisible();
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    const src = (await live(page, 'buf')).at(-1)!;
    expect(src.filters.filter(f => f.type === 'notch')).toHaveLength(0);
    await page.getByTestId('input-notch-center').fill('3000');
    await page.waitForTimeout(200);
    const after = (await live(page, 'buf')).at(-1)!;
    expect(after.filters.filter(f => f.type === 'notch')).toHaveLength(4);
    await page.getByTestId('button-play-pause').click();
  });
});

/* ================= Odyometre ================= */

test.describe('Odyometre', () => {
  test('rehberli akış: seviye adımı, eşik, sıradaki frekans, sonuç, indirme', async ({
    page,
  }) => {
    test.setTimeout(120_000); // 24 cevap, her biri bir saniyelik ton
    const errors = await open(page, '/audiometer');
    const band = page.getByTestId('audiometer-band');
    const level = async () =>
      parseInt(
        (await band.locator('.cap-label').last().textContent()) || '',
        10
      );
    const freq = async () =>
      parseInt(
        (await band.locator('.tabular').first().textContent()) || '',
        10
      );

    await expect(page.getByTestId('answer-heard')).toBeDisabled();
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(250);
    let tone = (await sources(page, 'osc')).at(-1)!;
    expect(tone.freq).toBe(1000);
    expect(tone.pan).toBe(0);
    const g30 = tone.gain;
    await expect(page.getByTestId('answer-heard')).toBeEnabled({
      timeout: 3000,
    });

    // Sanal dinleyici: her frekansta 20 dB ve üstünü duyar
    const answered: string[] = [];
    test.info().annotations.push({ type: 'cevaplar', description: '' });
    for (let i = 0; i < 80; i++) {
      test.info().annotations[0].description = answered.join(' ');
      if (await page.getByText(/All eight frequencies are done/i).isVisible())
        break;
      await expect(page.getByTestId('answer-heard')).toBeEnabled({
        timeout: 5000,
      });
      const f = await freq();
      const l = await level();
      const heard = l >= 20;
      answered.push(`${f}/${l}/${heard ? 'E' : 'H'}`);
      await page
        .getByTestId(heard ? 'answer-heard' : 'answer-not-heard')
        .click();
      if (i === 0) {
        await page.waitForTimeout(900);
        tone = (await sources(page, 'osc')).at(-1)!;
        expect(tone.gain).toBeLessThan(g30); // duydu: sıradaki daha kısık
      }
    }
    // Her frekans: 30 duydu, 20 duydu, 10 duymadı → eşik 20
    for (const f of [1000, 2000, 4000, 6000, 8000, 10000, 500, 250]) {
      expect(answered.filter(a => a.startsWith(`${f}/`))).toEqual([
        `${f}/30/E`,
        `${f}/20/E`,
        `${f}/10/H`,
      ]);
    }
    await expect(
      page.getByText(/All eight frequencies are done/i)
    ).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('button-download').click(),
    ]);
    const path = await download.path();
    const csv = readFileSync(path, 'utf8');
    expect(csv).toMatch(/1000/);
    expect(csv).toMatch(/20/);

    await page.getByTestId('button-clear').click();
    await expect(page.getByTestId('button-download')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('kulak, titrek ton, tablodan seçim, kalibrasyon', async ({ page }) => {
    await open(page, '/audiometer');
    await page.getByTestId('button-test-right').click();
    await page.getByTestId('button-tone-warble').click();
    await page.getByTestId('cell-4000-50').click();
    await expect(page.getByTestId('audiometer-band')).toContainText('4000');
    await page.getByTestId('button-play-pause').click();
    await page.waitForTimeout(300);
    const oscs = await sources(page, 'osc');
    const carrier = oscs.find(o => o.freq === 4000)!;
    expect(carrier.pan).toBe(1);
    expect(oscs.some(o => Math.abs((o.freq ?? 0) - 4.5) < 1e-6)).toBe(true); // titreşim
    await page.getByTestId('button-recalibrate').click();
    await expect(page.getByTestId('button-calibration-skip')).toBeVisible();
  });
});

/* ================= içerik sayfaları ================= */

test.describe('içerik sayfaları', () => {
  test('Bilgi: sekmeler, durum listesi, acil durum şeridi', async ({
    page,
  }) => {
    await open(page, '/learn');
    const urgent = page.getByTestId('alert-urgent');
    await expect(urgent.locator('ul')).toBeHidden();
    await urgent.locator('summary').click();
    await expect(urgent.locator('ul')).toBeVisible();

    for (const tab of [
      'conditions',
      'helps',
      'daily',
      'glossary',
      'sources',
      'symptoms',
    ]) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute(
        'aria-current',
        'page'
      );
    }
    await page.getByTestId('tab-conditions').click();
    await page.getByTestId('condition-Ssnhl').click();
    await expect(page.locator('article h2')).toContainText(/sudden/i);
    await expect(page.locator('article a')).toHaveCount(1);
  });

  test('Geri bildirim: kısa metin gönderilemez, gönderim yakalanıyor', async ({
    page,
  }) => {
    let sent: string | null = null;
    await page.route('https://formspree.io/**', async route => {
      sent = route.request().postData();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"ok":true}',
      });
    });
    await open(page, '/feedback');
    const submit = page.getByRole('button', { name: /send|submit/i });
    await page.locator('textarea').fill('kısa');
    await expect(submit).toBeDisabled();
    await page
      .locator('textarea')
      .fill('Tonal Masker coordinated reset works well for me.');
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect.poll(() => sent).toContain('coordinated reset');
    await expect(page.locator('textarea')).toBeHidden();
  });

  test('Hakkında: GitHub bağlantısı', async ({ page }) => {
    await open(page, '/about');
    await expect(page.getByRole('link', { name: /github/i })).toHaveAttribute(
      'href',
      'https://github.com/rebelias/Hearwell'
    );
  });
});
