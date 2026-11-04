import { Link } from 'wouter';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import SEO from '@/components/SEO';
import SpectrumBand, { type SpectrumColumn } from '@/components/SpectrumBand';

/*
 * Ana sayfa bir araç dizini. Üstte spektrum bandı: her sütun bir oktav
 * bandı, yükseklikler tipik bir işitme eğrisini andırıyor (4-6 kHz civarında
 * gürültü çentiği). Altında araçlar, kullanım sırasıyla numaralı.
 */

const HERO_COLUMNS: SpectrumColumn[] = [
  { start: 34 },
  { start: 40, label: '125' },
  { start: 46, label: '250' },
  { start: 52, label: '500' },
  { start: 56, label: '1k' },
  { start: 54, label: '2k' },
  { start: 50, label: '3k' },
  { start: 62, label: '4k' },
  { start: 66, label: '6k' },
  { start: 54, label: '8k' },
  { start: 44, label: '12k' },
  { start: 36, label: '16k' },
  { start: 30 },
];

const TOOLS = [
  { key: 'frequencyFinder', path: '/frequency-finder' },
  { key: 'audiometer', path: '/audiometer' },
  { key: 'tonalMasker', path: '/tonal-masker' },
  { key: 'noiseGenerator', path: '/noise-generator' },
  { key: 'notchedNoise', path: '/notched-noise' },
] as const;

const STEPS = [
  { key: 'find', path: '/frequency-finder' },
  { key: 'measure', path: '/audiometer' },
  { key: 'play', path: '/tonal-masker' },
  { key: 'rest', path: '/noise-generator' },
] as const;

/*
 * Her aracın küçük spektrumu: dokuz sütun, aracın sese ne yaptığını gösteriyor.
 * Frekans Bulucu tek perde, Odyometre eşik eğrisi, Ton Maskesi perdenin
 * çevresinde dört ton, Gürültü geniş bant, Çentikli Gürültü ortası boş.
 */
const GLYPHS: Record<
  (typeof TOOLS)[number]['key'],
  { h: number; on: boolean }[]
> = {
  frequencyFinder: [10, 12, 14, 16, 34, 16, 14, 12, 10].map((h, i) => ({
    h,
    on: i === 4,
  })),
  audiometer: [30, 31, 30, 28, 24, 16, 20, 26, 28].map(h => ({ h, on: true })),
  tonalMasker: [12, 14, 26, 30, 32, 28, 14, 12, 10].map((h, i) => ({
    h,
    on: i >= 2 && i <= 5,
  })),
  noiseGenerator: [30, 28, 27, 26, 24, 22, 20, 18, 16].map(h => ({
    h,
    on: true,
  })),
  notchedNoise: [26, 26, 26, 6, 4, 6, 26, 26, 26].map((h, i) => ({
    h,
    on: i < 3 || i > 5,
  })),
};

function ToolGlyph({ kind }: { kind: (typeof TOOLS)[number]['key'] }) {
  const cols = GLYPHS[kind];
  return (
    <svg width="84" height="40" viewBox="0 0 84 40" aria-hidden="true">
      <defs>
        <linearGradient id={`g-${kind}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e27b5c" />
          <stop offset="1" stopColor="#f6dcc3" />
        </linearGradient>
      </defs>
      {cols.map((c, i) => (
        <rect
          key={i}
          x={i * 9.4}
          y={40 - c.h}
          width="7.4"
          height={c.h}
          rx="1.5"
          fill={c.on ? `url(#g-${kind})` : '#fbeee3'}
          opacity={c.on ? 1 : 0.14}
        />
      ))}
    </svg>
  );
}

function Burst() {
  const lines = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r1 = i % 2 ? 4.5 : 6;
    const r2 = i % 2 ? 9 : 11.5;
    return (
      <line
        key={i}
        x1={13 + Math.cos(a) * r1}
        y1={13 + Math.sin(a) * r1}
        x2={13 + Math.cos(a) * r2}
        y2={13 + Math.sin(a) * r2}
      />
    );
  });
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 26 26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {lines}
    </svg>
  );
}

const pill =
  'cap-label !text-[12.5px] rounded-full border border-[#3a1c2a]/55 bg-[#faefe3]/25 px-5 py-3 text-[#3a1c2a] transition-colors hover:bg-[#faefe3]/60';

export default function Home() {
  const { t } = useTranslation(['home', 'navigation']);

  return (
    <>
      <SEO pageName="home" path="/" />

      <SpectrumBand
        columns={HERO_COLUMNS}
        className="h-[min(560px,82vh)] min-h-[480px]"
      >
        <div className="relative z-[2] mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr_auto_1fr_auto_1fr_auto] sm:items-start">
            {STEPS.map((s, i) => (
              <div key={s.key} className="contents">
                {i > 0 && (
                  <span
                    className="cap-label hidden text-center text-[#fbeee3]/55 sm:block"
                    aria-hidden="true"
                  >
                    {'//'}
                  </span>
                )}
                <Link
                  href={s.path}
                  className="cap-label max-w-[11rem] text-[#fbeee3]/85 hover:text-white"
                >
                  {t(`home:steps.${s.key}`)}
                </Link>
              </div>
            ))}
          </div>
        </div>

        <div className="absolute inset-x-0 top-[26%] z-[2] px-4 text-center">
          <h1 className="font-display text-[clamp(56px,10vw,128px)] font-bold leading-[0.9] tracking-[-0.045em] text-[#fff4ea]">
            HearWell
          </h1>
          <p className="mt-4 text-[17px] text-[#fff0e6]/90 sm:text-lg">
            {t('home:tagline')}
          </p>
        </div>

        <div className="absolute inset-x-4 bottom-8 z-[2] flex flex-col items-center gap-4 text-[#3a1c2a] sm:inset-x-6 sm:flex-row sm:items-end sm:justify-between lg:inset-x-8">
          <div className="cap-label hidden sm:block">
            {t('home:openSource')}
            <br />
            {t('home:free')}
          </div>
          <div className="flex items-center">
            <span className="grid h-[46px] w-[46px] place-items-center rounded-full border border-[#3a1c2a]/55 bg-[#faefe3]/25">
              <Burst />
            </span>
            <Link
              href="/frequency-finder"
              className={pill}
              data-testid="button-get-started"
            >
              {t('home:ctaFind')}
            </Link>
            <a href="#tools" className={pill} data-testid="button-learn-more">
              {t('home:ctaTools')}
            </a>
          </div>
          <div className="cap-label hidden text-right sm:block">
            {t('home:noAccount')}
            <br />
            {t('home:dataStays')}
          </div>
        </div>
      </SpectrumBand>

      {/* Araçlar, araç sayfalarındaki konsolun dilinde. Her aracın kendi
          küçük spektrumu var: ne yaptığını bir bakışta gösteriyor. */}
      <div
        id="tools"
        className="mx-auto max-w-5xl scroll-mt-16 px-4 py-12 sm:px-6"
      >
        <div className="overflow-hidden rounded-2xl bg-[#331827] text-[#fbeee3] shadow-[0_24px_60px_-28px_rgba(58,28,42,0.65)]">
          <div className="flex items-baseline justify-between gap-3 border-b border-[#fbeee3]/[0.09] px-5 py-3">
            <h2 className="cap-label text-[#fbeee3]/70">
              {t('home:toolsLabel')}
            </h2>
            <span className="text-[12.5px] text-[#fbeee3]/55">
              {t('home:startHint')}
            </span>
          </div>
          <ol className="grid gap-px bg-[#fbeee3]/[0.09]">
            {TOOLS.map((tool, i) => (
              <li key={tool.key} className="bg-[#331827]">
                <Link
                  href={tool.path}
                  data-testid={`link-tool-${tool.key}`}
                  className="group grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 px-5 py-4 transition-colors hover:bg-[#3d1d2d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#efb079] sm:grid-cols-[48px_84px_1fr_auto] sm:gap-x-5"
                >
                  <span className="tabular text-[34px] font-medium leading-none tracking-tight text-[#efb079]/80 transition-colors group-hover:text-[#efb079]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="hidden sm:block">
                    <ToolGlyph kind={tool.key} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="text-[18px] font-semibold tracking-tight text-[#fff4ea]">
                        {t(`navigation:${tool.key}`)}
                      </span>
                      {i === 0 && (
                        <span className="cap-label rounded-full bg-[#efb079]/[0.16] px-2 py-0.5 !text-[10px] text-[#efb079]">
                          {t('home:startHere')}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-[14px] leading-snug text-[#fbeee3]/65">
                      {t(`home:${tool.key}.description`)}
                    </span>
                  </span>
                  {/* Dolu düğme yalnızca başlangıç aracında */}
                  <span
                    className={`col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-5 text-[14px] font-semibold transition-colors sm:col-span-1 ${
                      i === 0
                        ? 'bg-[#e27b5c] text-[#2a120c] group-hover:bg-[#efb079]'
                        : 'border border-[#fbeee3]/25 text-[#fff4ea] group-hover:border-[#efb079] group-hover:text-[#efb079]'
                    }`}
                  >
                    {t('home:open')}
                    <ChevronRight
                      className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-10 max-w-2xl text-[13.5px] text-muted-foreground">
          <div className="cap-label mb-2">{t('home:medicalDisclaimer')}</div>
          <p>{t('home:disclaimerText')}</p>
        </div>
      </div>
    </>
  );
}
