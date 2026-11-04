import { useState, useEffect } from 'react';
import { Link } from 'wouter';
import * as SliderPrimitive from '@radix-ui/react-slider';
import {
  Play,
  Pause,
  Download,
  ChevronRight,
  Volume2,
  Crosshair,
  MoveHorizontal,
  Ear,
  Palette,
  SlidersVertical,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import {
  useNotchedNoise,
  NotchNoiseType,
  NotchEar,
  NotchedNoiseOptions,
} from '@/hooks/useNotchedNoise';
import { exportAudioAsWav, downloadBlob } from '@/lib/audioExport';
import { createNoiseBuffer } from '@/lib/noiseUtils';
import { useTranslation } from 'react-i18next';
import SEO from '@/components/SEO';
import SpectrumBand, {
  shortHz,
  type SpectrumColumn,
} from '@/components/SpectrumBand';
import {
  Console,
  ModuleGrid,
  Module,
  Unit,
  ConsoleSlider,
  Segmented,
  ValueInput,
  CONSOLE_BG,
} from '@/components/ConsoleControls';

const BAND_FREQUENCIES = [
  60, 125, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000,
];
const BAND_LABELS = [
  '60',
  '125',
  '250',
  '500',
  '1k',
  '2k',
  '4k',
  '8k',
  '12k',
  '16k',
];

const COLORS: Array<{ type: NotchNoiseType; key: string; values: number[] }> = [
  {
    type: 'white',
    key: 'noiseWhite',
    values: [50, 50, 50, 50, 50, 50, 50, 50, 50, 50],
  },
  {
    type: 'pink',
    key: 'noisePink',
    values: [70, 68, 65, 62, 58, 55, 52, 48, 45, 42],
  },
  {
    type: 'brown',
    key: 'noiseBrown',
    values: [80, 75, 70, 65, 60, 55, 50, 45, 40, 35],
  },
  {
    type: 'purple',
    key: 'noisePurple',
    values: [35, 38, 42, 45, 48, 52, 55, 58, 62, 65],
  },
  {
    type: 'grey',
    key: 'noiseGrey',
    values: [50, 48, 50, 48, 50, 48, 50, 48, 50, 48],
  },
];

// Band: üçte bir oktav aralıklı 24 sütun, 60 Hz ile 16 kHz arası
const COL_LO = 60;
const COL_STEPS = 3;
const COL_COUNT = 24;

// Çentiğin indirilen dosyada da aynı olması için ses motoruyla aynı kural
const NOTCH_STAGES = 4;
const notchStage = (center: number, w: number, i: number) => {
  const width = Math.max(0.25, w);
  const offset = (i - (NOTCH_STAGES - 1) / 2) * (width / NOTCH_STAGES);
  return {
    freq: Math.min(20000, Math.max(20, center * 2 ** offset)),
    q: 1.2 / width,
  };
};

function readNumber(key: string, min: number, max: number, fallback: number) {
  const v = parseFloat(localStorage.getItem(key) || '');
  return v >= min && v <= max ? v : fallback;
}

export default function NotchedNoise() {
  const { t } = useTranslation([
    'notchedNoise',
    'tonalMasker',
    'common',
    'tools',
    'navigation',
  ]);
  const [bandGains, setBandGains] = useState<number[]>(COLORS[0].values);
  const [noiseType, setNoiseType] = useState<NotchNoiseType>('white');
  const [volume, setVolume] = useState(() =>
    readNumber('notched-noise-volume', 0, 100, 30)
  );
  const [notchCenter, setNotchCenter] = useState(() =>
    readNumber('tinnitus-frequency', 50, 20000, 0)
  );
  const [notchWidth, setNotchWidth] = useState(() =>
    readNumber('notched-noise-width', 0.25, 2, 1)
  );
  const [ear, setEar] = useState<NotchEar>(() => {
    const v = localStorage.getItem('notched-noise-ear');
    return v === 'left' || v === 'right' ? v : 'both';
  });
  const { toast } = useToast();
  const noiseEngine = useNotchedNoise();

  const options = (
    over: Partial<NotchedNoiseOptions> = {}
  ): NotchedNoiseOptions => ({
    bandGains,
    noiseType,
    volume,
    stereoWidth: 'mono',
    notchCenter,
    notchWidthOct: notchWidth,
    ear,
    ...over,
  });

  const togglePlay = () => {
    if (noiseEngine.isPlaying) noiseEngine.stop();
    else noiseEngine.play(options());
  };

  const chooseColor = (c: (typeof COLORS)[0]) => {
    setBandGains(c.values);
    setNoiseType(c.type);
    if (noiseEngine.isPlaying) {
      noiseEngine.updateBandGains(c.values);
      noiseEngine.replaceNoiseSource(
        options({ bandGains: c.values, noiseType: c.type })
      );
    }
  };

  const handleBandChange = (index: number, value: number) => {
    const g = [...bandGains];
    g[index] = value;
    setBandGains(g);
    if (noiseEngine.isPlaying) noiseEngine.updateBandGains(g);
  };

  useEffect(() => {
    localStorage.setItem('notched-noise-volume', String(volume));
    if (noiseEngine.isPlaying) noiseEngine.updateVolume(volume);
  }, [volume, noiseEngine]);

  useEffect(() => {
    localStorage.setItem('notched-noise-width', String(notchWidth));
    noiseEngine.updateNotch(notchCenter, notchWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notchCenter, notchWidth]);

  useEffect(() => {
    localStorage.setItem('notched-noise-ear', ear);
    noiseEngine.updateEar(ear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ear]);

  const handleDownload = async () => {
    try {
      const blob = await exportAudioAsWav(30, offlineCtx => {
        const src = offlineCtx.createBufferSource();
        src.buffer = createNoiseBuffer(offlineCtx, noiseType);
        src.loop = true;
        const gain = offlineCtx.createGain();
        gain.gain.value = (volume / 100) * 0.3;
        let node: AudioNode = src;
        BAND_FREQUENCIES.forEach((freq, i) => {
          const f = offlineCtx.createBiquadFilter();
          f.type = 'peaking';
          f.frequency.value = freq;
          f.Q.value = 1.0;
          f.gain.value = ((bandGains[i] ?? 50) - 50) * 0.4;
          node.connect(f);
          node = f;
        });
        if (notchCenter > 0) {
          for (let i = 0; i < NOTCH_STAGES; i++) {
            const { freq, q } = notchStage(notchCenter, notchWidth, i);
            const f = offlineCtx.createBiquadFilter();
            f.type = 'notch';
            f.frequency.value = freq;
            f.Q.value = q;
            node.connect(f);
            node = f;
          }
        }
        node.connect(gain);
        gain.connect(offlineCtx.destination);
        src.start(0);
      });
      downloadBlob(
        blob,
        `notched-noise-${notchCenter || 'none'}hz-${new Date().toISOString().split('T')[0]}.wav`
      );
      toast({
        title: t('notchedNoise:audioDownloaded'),
        description: t('notchedNoise:audioDownloadedDesc', {
          type: t(
            `notchedNoise:${COLORS.find(c => c.type === noiseType)?.key}`
          ),
        }),
      });
    } catch {
      toast({
        title: t('notchedNoise:downloadFailed'),
        description: t('notchedNoise:downloadFailedDesc'),
        variant: 'destructive',
      });
    }
  };

  /* ---------- band: tüm aralık, çentik koyu boşluk olarak ---------- */
  const lo = notchCenter > 0 ? notchCenter * 2 ** (-notchWidth / 2) : 0;
  const hi = notchCenter > 0 ? notchCenter * 2 ** (notchWidth / 2) : 0;
  const gainAt = (f: number) => {
    const x = Math.log2(f);
    const xs = BAND_FREQUENCIES.map(Math.log2);
    if (x <= xs[0]) return bandGains[0];
    for (let i = 1; i < xs.length; i++) {
      if (x <= xs[i]) {
        const tt = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
        return bandGains[i - 1] + (bandGains[i] - bandGains[i - 1]) * tt;
      }
    }
    return bandGains[bandGains.length - 1];
  };
  const colTop = COL_LO * 2 ** (COL_COUNT / COL_STEPS);
  const columns: SpectrumColumn[] = Array.from(
    { length: COL_COUNT },
    (_, k) => {
      const c = COL_LO * 2 ** ((k + 0.5) / COL_STEPS);
      const inNotch = notchCenter > 0 && c >= lo && c <= hi;
      return {
        start: Math.round(78 - gainAt(c) * 0.5),
        label: k % 3 === 1 ? shortHz(c) : undefined,
        state: inNotch ? 'dead' : noiseEngine.isPlaying ? 'tone' : 'idle',
      };
    }
  );
  const pos = (f: number) =>
    (Math.log(f / COL_LO) / Math.log(colTop / COL_LO)) * 100;

  const colorKey = COLORS.find(c => c.type === noiseType)?.key ?? 'noiseWhite';
  const finderName = t('navigation:frequencyFinder');

  return (
    <>
      <SEO pageName="notchedNoise" path="/notched-noise" />

      <SpectrumBand
        columns={columns}
        markers={
          notchCenter > 0
            ? [
                {
                  left: pos(notchCenter),
                  kind: 'ceiling',
                  side: pos(notchCenter) > 70 ? 'left' : 'right',
                  top: 140,
                  label: (
                    <>
                      {t('notchedNoise:bandNotch')}
                      <br />
                      {notchCenter} Hz
                    </>
                  ),
                },
              ]
            : []
        }
        className="labels-raised h-[300px]"
        data-testid="notch-band"
      >
        <div className="relative z-[2] mx-auto max-w-5xl px-4 pt-5 sm:px-6">
          <h1 className="cap-label text-[#fbeee3]/85" data-testid="page-title">
            {t('notchedNoise:title')}
          </h1>
          <div className="mt-5 flex items-center gap-5 sm:gap-7">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={
                noiseEngine.isPlaying ? t('common:pause') : t('common:play')
              }
              title={
                noiseEngine.isPlaying ? t('common:pause') : t('common:play')
              }
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[#fff0e6]/60 bg-[#fff0e6]/10 text-white transition-colors hover:bg-[#fff0e6]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              data-testid="button-play-pause"
            >
              {noiseEngine.isPlaying ? (
                <Pause className="h-6 w-6" />
              ) : (
                <Play className="ml-1 h-6 w-6" />
              )}
            </button>
            <div className="min-w-0">
              <div className="text-[40px] font-semibold leading-none tracking-tight text-[#fff4ea] sm:text-[48px]">
                {t(`notchedNoise:${colorKey}`)}
              </div>
              <div className="cap-label mt-2.5 text-[#fbeee3]/85">
                {t('notchedNoise:noiseWord')}
                {notchCenter > 0 &&
                  ` · ${Math.round(lo)}-${Math.round(hi)} Hz`}{' '}
                · {t(`tools:${ear}`)} · {t('notchedNoise:volume')} {volume}%
              </div>
            </div>
          </div>
        </div>
      </SpectrumBand>

      <div className="relative z-[3] mx-auto -mt-12 max-w-5xl px-4 pb-16 sm:px-6">
        <Console>
          {notchCenter === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#fbeee3]/[0.09] bg-[#e27b5c]/[0.12] px-4 py-2.5 sm:px-5">
              <span className="text-[13px] text-[#fff4ea]">
                {t('notchedNoise:noPitch', { finder: finderName })}
              </span>
              <Link
                href="/frequency-finder"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#efb079] hover:text-[#fff4ea]"
              >
                {finderName}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}

          <ModuleGrid className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            <Module
              icon={Volume2}
              label={t('notchedNoise:volume')}
              value={
                <>
                  {volume}
                  <Unit>%</Unit>
                </>
              }
            >
              <ConsoleSlider
                value={volume}
                onChange={setVolume}
                min={0}
                max={100}
                step={1}
                label={t('notchedNoise:volume')}
                testId="slider-volume"
              />
            </Module>

            <Module
              icon={Crosshair}
              label={t('notchedNoise:notchFrequency')}
              value={
                <ValueInput
                  value={notchCenter || ''}
                  placeholder="?"
                  onChange={raw => {
                    const v = parseInt(raw, 10);
                    if (Number.isNaN(v)) setNotchCenter(0);
                    else if (v >= 50 && v <= 20000) setNotchCenter(v);
                  }}
                  min={50}
                  max={20000}
                  step={10}
                  unit="Hz"
                  label={t('notchedNoise:notchFrequency')}
                  testId="input-notch-center"
                />
              }
            >
              <ConsoleSlider
                value={notchCenter || 1000}
                onChange={setNotchCenter}
                min={100}
                max={16000}
                step={10}
                label={t('notchedNoise:notchFrequency')}
                testId="slider-notch-center"
              />
            </Module>

            <Module
              icon={MoveHorizontal}
              label={t('notchedNoise:notchWidth')}
              value={
                <>
                  {notchWidth}
                  <Unit>{t('notchedNoise:octave')}</Unit>
                </>
              }
            >
              <ConsoleSlider
                value={notchWidth}
                onChange={setNotchWidth}
                min={0.25}
                max={2}
                step={0.25}
                label={t('notchedNoise:notchWidth')}
                testId="slider-notch-width"
              />
            </Module>

            <Module icon={Ear} label={t('tonalMasker:earSelection')}>
              <Segmented
                value={ear}
                onChange={setEar}
                testIdPrefix="button-ear"
                options={(['left', 'both', 'right'] as const).map(e => ({
                  value: e,
                  label: t(`tools:${e}`),
                }))}
              />
            </Module>
          </ModuleGrid>

          <ModuleGrid className="grid-cols-1 border-t border-[#fbeee3]/[0.09] lg:grid-cols-[1fr_1.6fr_auto]">
            <Module icon={Palette} label={t('notchedNoise:color')}>
              <div className="flex flex-wrap gap-1.5" role="radiogroup">
                {COLORS.map(c => {
                  const active = noiseType === c.type;
                  return (
                    <button
                      key={c.type}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => chooseColor(c)}
                      className={`cap-label rounded-full border px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
                        active
                          ? 'border-[#fff4ea] bg-[#fff4ea] text-[#3a1c2a]'
                          : 'border-[#fbeee3]/20 text-[#fbeee3]/75 hover:border-[#fbeee3]/40 hover:text-white'
                      }`}
                      data-testid={`button-color-${c.type}`}
                    >
                      {t(`notchedNoise:${c.key}`)}
                    </button>
                  );
                })}
              </div>
            </Module>

            <Module icon={SlidersVertical} label={t('notchedNoise:eqLabel')}>
              <div className="grid grid-cols-10 gap-1">
                {bandGains.map((g, i) => (
                  <div
                    key={BAND_LABELS[i]}
                    className="flex flex-col items-center gap-1"
                  >
                    <SliderPrimitive.Root
                      orientation="vertical"
                      value={[g]}
                      onValueChange={([v]) => handleBandChange(i, v)}
                      min={0}
                      max={100}
                      step={1}
                      aria-label={`${t('notchedNoise:eqLabel')} ${BAND_LABELS[i]} Hz`}
                      className="relative flex h-16 w-5 touch-none select-none flex-col items-center"
                      data-testid={`slider-band-${i}`}
                    >
                      <SliderPrimitive.Track className="relative w-[3px] grow rounded-full bg-[#fbeee3]/15">
                        <SliderPrimitive.Range className="absolute w-full rounded-full bg-gradient-to-t from-[#e27b5c] to-[#efb079]" />
                      </SliderPrimitive.Track>
                      <SliderPrimitive.Thumb className="block h-3 w-3 rounded-full bg-[#fff4ea] shadow-[0_0_0_3px_rgba(239,176,121,0.2)] focus-visible:outline-none focus-visible:shadow-[0_0_0_5px_rgba(239,176,121,0.4)]" />
                    </SliderPrimitive.Root>
                    <span className="tabular text-[10px] text-[#fbeee3]/55">
                      {BAND_LABELS[i]}
                    </span>
                  </div>
                ))}
              </div>
            </Module>

            <div
              className="flex items-center px-4 py-3"
              style={{ background: CONSOLE_BG }}
            >
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#fbeee3]/25 px-5 text-[14px] font-semibold text-[#fff4ea] transition-colors hover:border-[#efb079] hover:text-[#efb079] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079]"
                data-testid="button-download"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('notchedNoise:downloadAudio')}{' '}
                <span className="tabular text-[12px] font-normal opacity-70">
                  30 s
                </span>
              </button>
            </div>
          </ModuleGrid>

          <p className="flex items-start gap-2.5 border-t border-[#fbeee3]/[0.09] px-4 py-2.5 text-[13px] text-[#fbeee3]/70 sm:px-5">
            <span
              className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#efb079]"
              aria-hidden="true"
            />
            {t('notchedNoise:howTo')}
          </p>
        </Console>

        <details className="group mt-14 border-t pt-6">
          <summary className="flex cursor-pointer list-none items-center justify-between font-display text-xl font-semibold tracking-tight">
            {t('notchedNoise:treatmentGuidelines')}
            <ChevronRight
              className="h-5 w-5 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-5 max-w-3xl space-y-3 text-[15px] leading-relaxed text-muted-foreground">
            <p>{t('notchedNoise:description')}</p>
            <p>{t('notchedNoise:treatmentGuidelinesText1')}</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>{t('notchedNoise:usageTip1')}</li>
              <li>{t('notchedNoise:usageTip2')}</li>
              <li>{t('notchedNoise:usageTip3')}</li>
              <li>{t('notchedNoise:usageTip4')}</li>
            </ul>
            <p className="text-sm">
              {t('notchedNoise:treatmentGuidelinesText2')}
            </p>
          </div>
        </details>
      </div>
    </>
  );
}
