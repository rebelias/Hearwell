import { test, expect, type Page } from '@playwright/test';

/*
 * Perde ve erişim testi, sanal dinleyicilerle.
 *
 * Sayfanın çaldığı her tonu ses motorunun içinden okuyoruz (frekans, tepe
 * seviyesi, hangi kulağa gittiği). Sanal dinleyici, işitme profili belli olan
 * biri gibi cevap veriyor. Sonra testin bu bilinen profili geri bulup
 * bulamadığına bakıyoruz. Gerçek kulakla deneme yapmadan ölçümün doğruluğunu
 * kontrol etmenin yolu bu.
 *
 * Hız için sayfanın bekleme süreleri 50 kat kısaltılıyor. Ses gerçekten
 * çalınmıyor (tarayıcı sessiz açılıyor); sonuç yalnızca planlanan tonlardan
 * hesaplanıyor, bu yüzden kısaltma ölçümü değiştirmiyor.
 */

test.use({
  launchOptions: {
    args: [
      '--mute-audio',
      '--disable-gpu',
      '--autoplay-policy=no-user-gesture-required',
    ],
    // Playwright'ın beklediği tarayıcı kurulu değilse elde olanı kullanmak için
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
});

type Ear = 'left' | 'right';
type Play = { freq: number; peak: number | null; pan: number | null };

interface Listener {
  /** Kulağa göre eşik, tam ölçeğe göre dB. Infinity: hiç duymaz. */
  threshold: (ear: Ear, freq: number) => number;
  /** Çınlama perdesi. Yoksa perde sorularında hep ilk sesi seçer. */
  pitch?: number;
  /** Sessiz tuzakta "duydum" der mi */
  falseAlarm?: boolean;
  /** Perde sorularında her zaman "birinci" diyen kullanıcı */
  alwaysFirst?: boolean;
}

// Sağ kulakta 6900 ile 7200 Hz arasında keskin uçurum, üstü ölü bölge.
// Sol kulak sağlam. Kayıtlı ölçümlere göre çizilmiş bir profil.
const EDGE_LO = 6900;
const EDGE_HI = 7200;
const edgeEar =
  (base: number, lo = EDGE_LO, hi = EDGE_HI) =>
  (ear: Ear, f: number) => {
    if (ear === 'left') return base;
    if (f <= lo) return base;
    if (f >= hi) return Infinity;
    return base + ((f - lo) / (hi - lo)) * 60;
  };

/** Terapi seviyesinin 5 dB altında duyulan en yüksek frekans: doğru tavan */
function trueCeiling(
  l: Listener,
  maskerDbAt: (f: number) => number,
  lo: number,
  hi: number
) {
  let best = lo;
  for (let f = lo; f <= hi; f += 5)
    if (maskerDbAt(f) - 5 >= l.threshold('right', f)) best = f;
  return best;
}
const flat = (db: number) => () => db;

const gainDb = (g: number) => 20 * Math.log10(g);

function audible(l: Listener, p: Play): boolean {
  if (!p.peak) return false;
  const db = gainDb(p.peak);
  const pan = p.pan ?? 0;
  if (pan > 0.5) return db >= l.threshold('right', p.freq);
  if (pan < -0.5) return db >= l.threshold('left', p.freq);
  return (
    db >= Math.min(l.threshold('right', p.freq), l.threshold('left', p.freq))
  );
}

const logDist = (a: number, b: number) => Math.abs(Math.log(a / b));

type Outcome = {
  summary: string;
  headline: string;
  context: string;
  pitchShown: string | null;
  saveText: string | null;
  storedPitch: string | null;
  plays: Play[];
  steps: number;
};

async function open(page: Page, seed: number, storage: Record<string, string>) {
  await page.addInitScript(
    ({ seed, storage }) => {
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);

      // Tekrarlanabilir rastgelelik: tuzak denemeleri ve bekleme süreleri
      let s = seed >>> 0;
      Math.random = () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };

      const realTimeout = window.setTimeout.bind(window);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).setTimeout = (
        fn: TimerHandler,
        ms?: number,
        ...rest: unknown[]
      ) => realTimeout(fn, (ms || 0) * 0.02, ...rest);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      w.__plays = [];
      w.__allPlays = [];
      w.__badGates = 0;
      let lastPeak: number | null = null;
      let lastPanner: StereoPannerNode | null = null;

      const curve = AudioParam.prototype.setValueCurveAtTime;
      AudioParam.prototype.setValueCurveAtTime = function (values, t, d) {
        const arr = Array.from(values as ArrayLike<number>);
        const first = arr[0],
          last = arr[arr.length - 1];
        if (first === 0)
          lastPeak = last; // açılış kapısı
        else if (last !== 0) w.__badGates++; // kapanış sıfıra inmiyorsa tık sesi
        return curve.call(this, values, t, d);
      };
      const csp = BaseAudioContext.prototype.createStereoPanner;
      BaseAudioContext.prototype.createStereoPanner = function () {
        const p = csp.call(this);
        lastPanner = p;
        return p;
      };
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...a: [number?]) {
        const rec = {
          freq: this.frequency.value,
          peak: lastPeak,
          pan: lastPanner ? lastPanner.pan.value : null,
        };
        w.__plays.push(rec);
        w.__allPlays.push(rec);
        return start.apply(this, a);
      };
    },
    { seed, storage }
  );
  // The lab pages are not deployed; serve the file from lab/ on the app's
  // origin so localStorage behaves as it would on the site.
  await page.route('**/lab/reach-test.html', route =>
    route.fulfill({ path: 'lab/reach-test.html', contentType: 'text/html' })
  );
  await page.goto('/lab/reach-test.html');
}

const BOXES = [
  'orientBox',
  'pitchBox',
  'abBox',
  'confirmBox',
  'answerBox',
] as const;

async function drive(page: Page, l: Listener): Promise<Outcome> {
  let steps = 0;
  for (;;) {
    const handle = await page.waitForFunction(
      boxes => {
        const vis = (id: string) => {
          const el = document.getElementById(id);
          return !!el && !el.classList.contains('hidden');
        };
        if (vis('results')) return 'results';
        for (const id of boxes) if (vis(id)) return id;
        return null;
      },
      BOXES as unknown as string[],
      { timeout: 15_000, polling: 10 }
    );
    const state = (await handle.jsonValue()) as string;
    if (state === 'results') break;
    if (++steps > 600) throw new Error('Test bitmedi: 600 adımı geçti');

    const plays: Play[] = await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      const p = w.__plays;
      w.__plays = [];
      return p;
    });
    const [a, b] = plays;
    let click: string;

    if (state === 'orientBox') {
      click = 'orientNext';
    } else if (state === 'answerBox') {
      const heard = plays.length
        ? plays.some(p => audible(l, p))
        : !!l.falseAlarm;
      click = heard ? 'yes' : 'no';
    } else if (state === 'pitchBox') {
      const hA = audible(l, a),
        hB = audible(l, b);
      if (l.alwaysFirst) click = 'pitchA';
      else if (hA && hB) {
        const dA = logDist(a.freq, l.pitch!),
          dB = logDist(b.freq, l.pitch!);
        click =
          Math.abs(dA - dB) < Math.log(1.02)
            ? 'pitchSame'
            : dA < dB
              ? 'pitchA'
              : 'pitchB';
      } else if (hA) click = 'pitchOnlyA';
      else if (hB) click = 'pitchOnlyB';
      else click = 'pitchNone';
    } else if (state === 'abBox') {
      const hA = audible(l, a),
        hB = audible(l, b);
      if (l.alwaysFirst || (hA && !hB)) click = 'pickA';
      else if (hB && !hA) click = 'pickB';
      else
        click =
          logDist(a.freq, l.pitch!) <= logDist(b.freq, l.pitch!)
            ? 'pickA'
            : 'pickB';
    } else {
      // confirmBox: tek ton, çınlamaya yüzde 6 yakınsa "benziyor"
      const ok =
        l.alwaysFirst ||
        (audible(l, a) && logDist(a.freq, l.pitch!) < Math.log(1.06));
      click = ok ? 'confirmYes' : 'confirmNo';
    }
    await page.evaluate(id => document.getElementById(id)!.click(), click);
  }

  return page
    .evaluate(() => {
      const vis = (id: string) =>
        !document.getElementById(id)!.classList.contains('hidden');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      return {
        summary: (document.getElementById('summary') as HTMLTextAreaElement)
          .value,
        headline: document.getElementById('headline')!.textContent || '',
        context: document.getElementById('resultContext')!.textContent || '',
        pitchShown: vis('pitchResult')
          ? document.getElementById('pitchBig')!.textContent
          : null,
        saveText: vis('saveBox')
          ? document.getElementById('saveCeiling')!.textContent
          : null,
        storedPitch: localStorage.getItem('tinnitus-frequency'),
        plays: w.__allPlays,
        steps: 0,
      };
    })
    .then(o => ({ ...o, steps }));
}

/** Ham veriden ton başına eşik: sayı, "<=" ile alt sınır, ya da duyulmadı */
function thresholds(summary: string) {
  const out: Record<number, { db: number | null; floored: boolean }> = {};
  for (const m of summary.matchAll(
    /^(\d+) Hz {2}-> {2}esik (<=)?(-?\d+) dB/gm
  )) {
    out[+m[1]] = { db: +m[3], floored: !!m[2] };
  }
  for (const m of summary.matchAll(/^(\d+) Hz {2}-> {2}test tavaninda/gm)) {
    out[+m[1]] = { db: null, floored: false };
  }
  return out;
}

async function chooseEar(page: Page, ear: 'right' | 'left' | 'both') {
  await page.locator(`#ear button[data-ear="${ear}"]`).click();
}

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  return errors;
}

test.describe('Perde ve erişim testi, sanal dinleyici', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'ses motoru kancaları Chromium için yazıldı'
  );

  test('kulak seçilmeden başlamıyor', async ({ page }) => {
    await open(page, 1, {});
    await page.locator('#start').click();
    await expect(page.locator('#setup')).toBeVisible();
    await expect(page.locator('#test')).toBeHidden();
    await page.locator('#startFind').click();
    await expect(page.locator('#test')).toBeHidden();
  });

  test('ayarlar Ton Maskesi kayıtlarından okunuyor', async ({ page }) => {
    await open(page, 1, {
      'tonal-masker-volume': '8',
      'tinnitus-frequency': '6700',
    });
    await expect(page.locator('#volVal')).toHaveText('8%');
    await expect(page.locator('#ftVal')).toHaveText('6700 Hz');
    await expect(page.locator('#preview')).toContainText('4188');
  });

  for (const seed of [1, 2, 3]) {
    test(`kenar profili, perde bulma ve eşik (tohum ${seed})`, async ({
      page,
    }) => {
      const errors = watchErrors(page);
      await open(page, seed, { 'tonal-masker-volume': '8' });
      await chooseEar(page, 'right');
      await page.locator('#startFind').click();
      const l: Listener = { threshold: edgeEar(-55), pitch: 6700 };
      const o = await drive(page, l);
      console.log(`\n--- tohum ${seed}, ${o.steps} cevap ---\n${o.summary}\n`);

      expect(errors, 'sayfa hatası').toEqual([]);

      // Perde: yüzde 4 içinde
      const found = parseInt(o.pitchShown || '0', 10);
      expect(logDist(found, 6700)).toBeLessThan(Math.log(1.04));
      expect(+(o.storedPitch || 0)).toBe(found);

      // Bütün sesler sağ kulağa gitti, hiçbiri tavanı aşmadı, kapılar temiz
      expect(o.plays.length).toBeGreaterThan(20);
      expect(o.plays.every(p => p.pan === 1)).toBe(true);
      expect(Math.max(...o.plays.map(p => p.peak || 0))).toBeLessThanOrEqual(
        0.7
      );
      expect(
        await page.evaluate(
          () => (window as unknown as { __badGates: number }).__badGates
        )
      ).toBe(0);

      // Eşikler: duyulan tonlarda gerçek eşiğe 5 dB içinde ve altında değil
      const th = thresholds(o.summary);
      const tones = Object.keys(th)
        .map(Number)
        .sort((x, y) => x - y);
      expect(tones).toHaveLength(4);
      for (const f of tones) {
        const truth = l.threshold('right', f);
        if (truth === Infinity || truth > -9) {
          expect(th[f].db, `${f} Hz duyulmamalıydı`).toBeNull();
        } else {
          expect(th[f].db, `${f} Hz`).not.toBeNull();
          expect(th[f].db!).toBeGreaterThanOrEqual(Math.floor(truth));
          expect(th[f].db!).toBeLessThanOrEqual(truth + 5);
        }
      }

      // Rapor kulağı söylüyor ve tavan öneriyor. Öneri gerçek kenarı 100 Hz
      // içinde buluyor, kenarı aşmıyor ve perdenin altına düşmüyor.
      expect(o.context).toContain('Sağ kulak');
      expect(o.summary).toContain('KULAK: SAG');
      expect(o.summary).toContain('KENAR ARAMA');
      expect(o.saveText).toMatch(/İşitme tavanını \d+ Hz/);
      const ceiling = parseInt(o.saveText!.match(/(\d+) Hz/)![1], 10);
      // Terapi seviyesi bu profilde kabaca -22 dB (ses %8)
      const truth = trueCeiling(l, () => gainDb(0.08), EDGE_LO - 200, EDGE_HI);
      expect(ceiling).toBeLessThanOrEqual(truth);
      expect(ceiling).toBeGreaterThanOrEqual(truth - 100);
      expect(ceiling).toBeGreaterThan(found);
      console.log(
        `önerilen tavan ${ceiling} Hz, doğru tavan ${truth} Hz, perde ${found} Hz`
      );
    });
  }

  test('başka bir kulakta da kenarı buluyor (3000 Hz kenar, perdemi biliyorum yolu)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page, 10, {
      'tonal-masker-volume': '20',
      'tinnitus-frequency': '2800',
    });
    await chooseEar(page, 'right');
    await page.locator('#start').click();
    const l: Listener = { threshold: edgeEar(-50, 3000, 3300), pitch: 2800 };
    const o = await drive(page, l);
    console.log(`\n--- 3000 Hz kenar ---\n${o.summary}\n`);
    expect(errors).toEqual([]);
    expect(o.saveText).toMatch(/İşitme tavanını \d+ Hz/);
    const ceiling = parseInt(o.saveText!.match(/(\d+) Hz/)![1], 10);
    const truth = trueCeiling(l, () => gainDb(0.2), 2800, 3300);
    expect(ceiling).toBeLessThanOrEqual(truth);
    expect(ceiling).toBeGreaterThanOrEqual(truth - 100);
  });

  test('iki kulak seçilirse sağlam kulak ölçülüyor ve rapor bunu söylüyor', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page, 4, {
      'tonal-masker-volume': '8',
      'tinnitus-frequency': '6700',
    });
    await chooseEar(page, 'both');
    await page.locator('#start').click();
    const o = await drive(page, { threshold: edgeEar(-55), pitch: 6700 });
    expect(errors).toEqual([]);
    expect(o.plays.every(p => p.pan === 0)).toBe(true);
    expect(o.context).toContain('İki kulak birden');
    expect(o.summary).toContain('KULAK: IKI KULAK');
  });

  test('normal işitme, perdemi biliyorum yolu', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, 5, {
      'tonal-masker-volume': '30',
      'tinnitus-frequency': '4000',
    });
    await chooseEar(page, 'left');
    await page.locator('#start').click();
    const o = await drive(page, { threshold: flat(-45), pitch: 4000 });
    expect(errors).toEqual([]);
    expect(o.pitchShown).toBeNull();
    expect(o.headline).toContain('Dört tonun dördü');
    expect(o.saveText).toBeNull();
    expect(o.plays.every(p => p.pan === -1)).toBe(true);
    const th = thresholds(o.summary);
    for (const f of Object.keys(th).map(Number)) {
      expect(th[f].db!).toBeGreaterThanOrEqual(-45);
      expect(th[f].db!).toBeLessThanOrEqual(-40);
    }
  });

  test('çok iyi kulak ölçüm alt sınırına dayanınca "en az" yazıyor', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page, 6, {
      'tonal-masker-volume': '30',
      'tinnitus-frequency': '4000',
    });
    await chooseEar(page, 'right');
    await page.locator('#start').click();
    const o = await drive(page, { threshold: flat(-90), pitch: 4000 });
    expect(errors).toEqual([]);
    const th = thresholds(o.summary);
    expect(Object.values(th).every(t => t.floored && t.db === -66)).toBe(true);
    expect(o.headline).toContain('alt sınırımıza');
    await expect(page.locator('#resultTable')).toContainText('≤ -66 dB');
  });

  test('sessiz denemelerde "duydum" diyen kullanıcıya güvenilmez diyor', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page, 7, {
      'tonal-masker-volume': '30',
      'tinnitus-frequency': '4000',
    });
    await chooseEar(page, 'right');
    await page.locator('#start').click();
    const o = await drive(page, {
      threshold: flat(-45),
      pitch: 4000,
      falseAlarm: true,
    });
    expect(errors).toEqual([]);
    const m = o.summary.match(/Sessiz tuzak: (\d+)\/(\d+)/)!;
    expect(+m[2]).toBeGreaterThanOrEqual(2);
    expect(+m[1]).toBe(+m[2]);
    expect(o.headline).toContain('güvenilir değil');
    expect(o.saveText).toBeNull();
  });

  test('düşük perde de bulunuyor', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, 8, { 'tonal-masker-volume': '20' });
    await chooseEar(page, 'left');
    await page.locator('#startFind').click();
    const o = await drive(page, { threshold: flat(-50), pitch: 1500 });
    expect(errors).toEqual([]);
    const found = parseInt(o.pitchShown || '0', 10);
    expect(logDist(found, 1500)).toBeLessThan(Math.log(1.04));
  });

  test('hep "birinci" diyen kullanıcının sınıra dayanan sonucu kaydedilmiyor', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page, 9, {
      'tonal-masker-volume': '8',
      'tinnitus-frequency': '6700',
    });
    await chooseEar(page, 'right');
    await page.locator('#startFind').click();
    const o = await drive(page, { threshold: flat(-50), alwaysFirst: true });
    expect(errors).toEqual([]);
    expect(o.headline).toContain('sınıra dayandı');
    expect(o.storedPitch).toBe('6700');
    // Uydurma perde etrafında eşik ölçümü yapıp kullanıcıyı dakikalarca bekletmemeli
    expect(o.summary).not.toContain('ESIK OLCUMU');
  });
});
