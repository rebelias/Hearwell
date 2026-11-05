import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'wouter';
import {
  Play,
  Pause,
  ChevronRight,
  Volume1,
  Volume2,
  AudioWaveform,
  AudioLines,
  Ear,
  MoveHorizontal,
  ArrowUpToLine,
  Timer,
  Hourglass,
  Coffee,
  Gauge,
  ChevronsUpDown,
  Shuffle,
  Trees,
} from 'lucide-react';
import type { WaveformType } from '@/components/WaveformSelector';
import SpectrumBand, {
  shortHz,
  type SpectrumColumn,
  type SpectrumMarker,
} from '@/components/SpectrumBand';
import {
  Console,
  ModuleGrid,
  Module,
  Unit,
  ConsoleSlider,
  Segmented,
  ValueInput,
  modeGlyphPath,
  waveGlyphPath,
  CONSOLE_BG,
} from '@/components/ConsoleControls';
import { useToast } from '@/hooks/use-toast';
import {
  useTonalMasker,
  generateCRFrequencies,
  ModulationType,
  EarSelection,
  BackgroundSound,
} from '@/hooks/useTonalMasker';
import { useTranslation } from 'react-i18next';
import SEO from '@/components/SEO';

const MODES: { value: ModulationType; tag: string }[] = [
  { value: 'am', tag: 'AM' },
  { value: 'fm', tag: 'FM' },
  { value: 'both', tag: 'AM+FM' },
  { value: 'cr', tag: 'CR' },
];

const WAVES: WaveformType[] = [
  'sine',
  'square',
  'triangle',
  'sawtooth',
  'filtered',
  'noise',
];

const BACKGROUNDS: BackgroundSound[] = [
  'none',
  'white',
  'pink',
  'cicadas',
  'birds',
  'ocean',
  'rain',
];

/* ---------- spektrum bandı: ayarların görüntüsü ---------- */

// Sekizde bir oktav aralıklı sütunlar. CR tonları birbirinden yaklaşık
// yedide bir oktav uzakta; daha seyrek sütunlarda iki ton aynı sütuna düşüyordu.
const BAND_STEPS_PER_OCT = 8;
const BAND_COLUMNS = 20;
const BAND_BELOW_OCT = 1.5; // perdenin altında kalan oktav

interface TonalBandProps {
  frequency: number;
  tones: number[];
  ceiling: number;
  mode: ModulationType;
  isPlaying: boolean;
  modulationRate: number;
  getActiveTone: () => number | null;
  title: string;
  meta: ReactNode;
  pitchLabel: string;
  ceilingLabel: string;
  playLabel: string;
  pauseLabel: string;
  onPlay: () => void;
}

function TonalBand({
  frequency,
  tones,
  ceiling,
  mode,
  isPlaying,
  modulationRate,
  getActiveTone,
  title,
  meta,
  pitchLabel,
  ceilingLabel,
  playLabel,
  pauseLabel,
  onPlay,
}: TonalBandProps) {
  const lo = frequency * 2 ** -BAND_BELOW_OCT;
  const hi = lo * 2 ** (BAND_COLUMNS / BAND_STEPS_PER_OCT);
  const centers = useMemo(
    () =>
      Array.from(
        { length: BAND_COLUMNS },
        (_, k) => lo * 2 ** ((k + 0.5) / BAND_STEPS_PER_OCT)
      ),
    [lo]
  );
  const nearest = (f: number) => {
    let best = 0;
    centers.forEach((c, k) => {
      if (Math.abs(Math.log(c / f)) < Math.abs(Math.log(centers[best] / f)))
        best = k;
    });
    return best;
  };
  // Her ton kendi sütununu alır: en yakını doluysa bir sonraki en yakın boş
  // sütun. Dört ton her zaman dört ayrı sütun olarak görünür.
  const toneKey = tones.join(',');
  const toneColOf = useMemo(() => {
    const taken = new Set<number>();
    const map = new Map<number, number>();
    [...tones]
      .sort((a, b) => a - b)
      .forEach(f => {
        const order = centers
          .map((c, k) => ({ k, d: Math.abs(Math.log(c / f)) }))
          .sort((a, b) => a.d - b.d);
        const pick = order.find(o => !taken.has(o.k)) ?? order[0];
        taken.add(pick.k);
        map.set(f, pick.k);
      });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toneKey, centers]);
  const toneCols = new Set(toneColOf.values());

  // Çalan CR tonunu ses saatinden oku; sütun sesle aynı anda yanar
  const [activeCol, setActiveCol] = useState<number | null>(null);
  useEffect(() => {
    if (!isPlaying || mode !== 'cr') {
      setActiveCol(null);
      return;
    }
    let raf = 0;
    let last: number | null = null;
    const tick = () => {
      const f = getActiveTone();
      const col = f == null ? null : (toneColOf.get(f) ?? nearest(f));
      if (col !== last) {
        last = col;
        setActiveCol(col);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, mode, centers, toneColOf]);

  const columns: SpectrumColumn[] = centers.map((c, k) => {
    const start = Math.round(20 + 10 * Math.sin(k * 0.8) + k * 0.9);
    const label = k % 4 === 2 ? shortHz(c) : undefined;
    // Ton sütunu hiçbir zaman sönük çizilmez: tonlar her zaman tavanın
    // altında, ama sütunun ortası tavanın biraz üstüne düşebiliyor.
    if (!toneCols.has(k)) {
      const dead = c > 20000 || (ceiling > 0 && c > ceiling);
      return { start, label, state: dead ? 'dead' : 'muted' };
    }
    if (isPlaying && mode !== 'cr') {
      return {
        start,
        label,
        state: 'pulse',
        pulseSec: 1 / Math.max(0.1, modulationRate),
      };
    }
    return { start, label, state: activeCol === k ? 'lit' : 'tone' };
  });

  const pos = (f: number) => (Math.log(f / lo) / Math.log(hi / lo)) * 100;
  const markers: SpectrumMarker[] = [
    {
      left: pos(frequency),
      kind: 'line',
      side: 'left',
      top: 150,
      label: (
        <>
          {pitchLabel}
          <br />
          {frequency} Hz
        </>
      ),
    },
  ];
  if (ceiling > 0 && ceiling > lo && ceiling < hi) {
    markers.push({
      left: pos(ceiling),
      kind: 'ceiling',
      side: 'right',
      top: 118,
      label: (
        <>
          {ceilingLabel}
          <br />
          {ceiling} Hz
        </>
      ),
    });
  }

  return (
    <SpectrumBand
      columns={columns}
      markers={markers}
      className="labels-raised h-[300px]"
      data-testid="tonal-band"
    >
      <div className="relative z-[2] mx-auto max-w-5xl px-4 pt-5 sm:px-6">
        <h1 className="cap-label text-[#fbeee3]/85" data-testid="page-title">
          {title}
        </h1>
        <div className="mt-5 flex items-center gap-5 sm:gap-7">
          <button
            type="button"
            onClick={onPlay}
            aria-label={isPlaying ? pauseLabel : playLabel}
            title={isPlaying ? pauseLabel : playLabel}
            className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[#fff0e6]/60 bg-[#fff0e6]/10 text-white transition-colors hover:bg-[#fff0e6]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            data-testid="button-play-pause"
          >
            {isPlaying ? (
              <Pause className="h-6 w-6" />
            ) : (
              <Play className="ml-1 h-6 w-6" />
            )}
          </button>
          <div className="min-w-0">
            <div className="tabular text-[44px] font-semibold leading-none tracking-tight text-[#fff4ea] sm:text-[56px]">
              {frequency}
              <span className="ml-1.5 text-xl font-medium text-[#fff4ea]/80 sm:text-2xl">
                Hz
              </span>
            </div>
            <div
              className="cap-label mt-2.5 text-[#fbeee3]/85"
              data-testid="text-transport-summary"
            >
              {meta}
            </div>
          </div>
        </div>
      </div>
    </SpectrumBand>
  );
}

/* ---------- sayfa ---------- */

export default function TonalMasker() {
  const { t } = useTranslation(['tonalMasker', 'common', 'tools']);
  const [frequency, setFrequency] = useState(() => {
    const savedFrequency = localStorage.getItem('tinnitus-frequency');
    if (savedFrequency) {
      const parsedFreq = parseInt(savedFrequency, 10);
      if (parsedFreq >= 50 && parsedFreq <= 20000) {
        return parsedFreq;
      }
    }
    return 4000;
  });
  const [modulationType, setModulationType] = useState<ModulationType>('am');
  const [modulationRate, setModulationRate] = useState(1);
  const [modulationDepth, setModulationDepth] = useState(50);
  // Kaydediliyor çünkü bu değer terapinin gerçekte hangi seviyede çaldığını
  // belirliyor, ve erişim/eşik testinin bunu bilmesi gerekiyor. Elle eşitlemeye
  // bırakıldığında tutarlı biçimde yanlış giriliyordu.
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('tonal-masker-volume');
    const parsed = saved ? parseInt(saved, 10) : NaN;
    return parsed >= 0 && parsed <= 100 ? parsed : 30;
  });
  const [waveform, setWaveform] = useState<WaveformType>('sine');
  const [earSelection, setEarSelection] = useState<EarSelection>('both');
  const [crToneDuration, setCrToneDuration] = useState(200);
  const [crGapDuration, setCrGapDuration] = useState(50);
  // Sayfanın kendi önerisi %20-30; eskiden %10 ile açılıyordu ve kendi
  // ipucuyla çelişiyordu.
  const [crFrequencySpread, setCrFrequencySpread] = useState(25);
  const [randomizeModulation, setRandomizeModulation] = useState(false);
  const [modulationRateRange, setModulationRateRange] = useState<
    [number, number]
  >([0.5, 2]);
  const [modulationDepthRange, setModulationDepthRange] = useState<
    [number, number]
  >([30, 70]);
  const [randomizationInterval, setRandomizationInterval] = useState(5000);
  const [backgroundSound, setBackgroundSound] =
    useState<BackgroundSound>('none');
  const [crRestPeriods, setCrRestPeriods] = useState(true);
  const [crCeiling, setCrCeiling] = useState(() => {
    const saved = localStorage.getItem('hearing-ceiling');
    const parsed = saved ? parseInt(saved, 10) : 0;
    return parsed >= 500 && parsed <= 20000 ? parsed : 0;
  });
  const [backgroundVolume, setBackgroundVolume] = useState(20);
  const [hasFrequency, setHasFrequency] = useState(() => {
    return localStorage.getItem('tinnitus-frequency') !== null;
  });
  const { toast } = useToast();

  const audioEngine = useTonalMasker({
    frequency,
    modulationType,
    modulationRate,
    modulationDepth,
    volume,
    waveform,
    earSelection,
    crToneDuration,
    crGapDuration,
    crFrequencySpread,
    crCeiling,
    crCyclesOff: crRestPeriods ? 2 : 0,
    randomizeModulation,
    modulationRateRange,
    modulationDepthRange,
    randomizationInterval,
    backgroundSound,
    backgroundVolume,
  });

  // Check URL parameters on mount
  useEffect(() => {
    // Check URL parameters (intentionally overriding localStorage values)
    const params = new URLSearchParams(window.location.search);
    const freq = params.get('freq');
    const modType = params.get('modType');
    const modRate = params.get('modRate');
    const modDepth = params.get('modDepth');
    const vol = params.get('vol');
    const wave = params.get('wave');
    const ear = params.get('ear');

    if (freq) {
      const parsedFreq = parseInt(freq, 10);
      if (parsedFreq >= 50 && parsedFreq <= 20000) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFrequency(parsedFreq);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setHasFrequency(true);
      }
    }

    if (modType && ['am', 'fm', 'both', 'cr'].includes(modType)) {
      setModulationType(modType as ModulationType);
    }

    const crToneDur = params.get('crToneDur');
    const crGapDur = params.get('crGapDur');
    const crSpread = params.get('crSpread');

    if (crToneDur) {
      const parsed = parseInt(crToneDur, 10);
      if (parsed >= 50 && parsed <= 1000) {
        setCrToneDuration(parsed);
      }
    }

    if (crGapDur) {
      const parsed = parseInt(crGapDur, 10);
      if (parsed >= 0 && parsed <= 500) {
        setCrGapDuration(parsed);
      }
    }

    if (crSpread) {
      const parsed = parseInt(crSpread, 10);
      if (parsed >= 1 && parsed <= 50) {
        setCrFrequencySpread(parsed);
      }
    }

    if (modRate) {
      const parsedRate = parseFloat(modRate);
      if (parsedRate >= 0.1 && parsedRate <= 10) {
        setModulationRate(parsedRate);
      }
    }

    if (modDepth) {
      const parsedDepth = parseInt(modDepth, 10);
      if (parsedDepth >= 0 && parsedDepth <= 100) {
        setModulationDepth(parsedDepth);
      }
    }

    if (vol) {
      const parsedVol = parseInt(vol, 10);
      if (parsedVol >= 0 && parsedVol <= 100) {
        setVolume(parsedVol);
      }
    }

    if (
      wave &&
      ['sine', 'square', 'triangle', 'sawtooth', 'filtered'].includes(wave)
    ) {
      setWaveform(wave as WaveformType);
    }

    if (ear && ['left', 'right', 'both'].includes(ear)) {
      setEarSelection(ear as EarSelection);
    }
  }, []);

  useEffect(() => {
    audioEngine.updateFrequency(frequency);
  }, [frequency]);

  useEffect(() => {
    audioEngine.updateModulationType(modulationType);
  }, [modulationType]);

  useEffect(() => {
    audioEngine.updateModulationRate(modulationRate);
  }, [modulationRate]);

  useEffect(() => {
    audioEngine.updateModulationDepth(modulationDepth);
  }, [modulationDepth]);

  useEffect(() => {
    audioEngine.updateVolume(volume);
  }, [volume]);

  useEffect(() => {
    audioEngine.updateWaveform(waveform);
  }, [waveform]);

  useEffect(() => {
    audioEngine.updateEarSelection(earSelection);
  }, [earSelection]);

  useEffect(() => {
    audioEngine.updateCRToneDuration(crToneDuration);
  }, [crToneDuration]);

  useEffect(() => {
    audioEngine.updateCRGapDuration(crGapDuration);
  }, [crGapDuration]);

  useEffect(() => {
    audioEngine.updateCRFrequencySpread(crFrequencySpread);
  }, [crFrequencySpread]);

  useEffect(() => {
    audioEngine.updateRandomizeModulation(randomizeModulation);
  }, [randomizeModulation]);

  useEffect(() => {
    audioEngine.updateModulationRateRange(modulationRateRange);
  }, [modulationRateRange]);

  useEffect(() => {
    audioEngine.updateModulationDepthRange(modulationDepthRange);
  }, [modulationDepthRange]);

  useEffect(() => {
    audioEngine.updateRandomizationInterval(randomizationInterval);
  }, [randomizationInterval]);

  useEffect(() => {
    audioEngine.updateCRCyclesOff(crRestPeriods ? 2 : 0);
  }, [crRestPeriods]);

  useEffect(() => {
    localStorage.setItem('tonal-masker-volume', String(volume));
  }, [volume]);

  useEffect(() => {
    if (crCeiling > 0) {
      localStorage.setItem('hearing-ceiling', String(crCeiling));
    } else {
      localStorage.removeItem('hearing-ceiling');
    }
    audioEngine.updateCRCeiling(crCeiling);
  }, [crCeiling]);

  useEffect(() => {
    audioEngine.updateBackgroundSound(backgroundSound);
  }, [backgroundSound]);

  useEffect(() => {
    audioEngine.updateBackgroundVolume(backgroundVolume);
  }, [backgroundVolume]);

  const handlePlay = async () => {
    try {
      await audioEngine.resumeAudioContext();
      audioEngine.toggle();
    } catch {
      toast({
        title: t('common:error', 'Error'),
        description: t(
          'common:playbackError',
          'Failed to start playback. Please try again.'
        ),
        variant: 'destructive',
      });
    }
  };

  const crTones = generateCRFrequencies(
    frequency,
    crFrequencySpread,
    crCeiling
  );
  const isCR = modulationType === 'cr';

  const setFreq = (value: number) => {
    setFrequency(value);
    setHasFrequency(true);
  };

  /* ---------- konsol: çalma biçimi ---------- */
  const modeRow = (
    <div>
      <ModuleGrid className="grid-cols-2 lg:grid-cols-4">
        {MODES.map(m => {
          const active = modulationType === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setModulationType(m.value)}
              // Dar ekranda çizim adın üstünde: yan yana durunca iki sütunlu
              // telefon düzeninde ad yan karoya taşıyordu
              className={`group relative flex min-w-0 flex-col items-start gap-2 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#efb079] sm:px-6 lg:flex-row lg:items-center lg:gap-3.5 ${
                active ? '' : 'hover:bg-white/[0.03]'
              }`}
              style={{ background: active ? '#43202f' : CONSOLE_BG }}
              data-testid={`radio-mode-${m.value}`}
            >
              {active && (
                <span
                  className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#e27b5c] to-[#efb079]"
                  aria-hidden="true"
                />
              )}
              <span className="shrink-0">
                <svg
                  width="48"
                  height="24"
                  viewBox="0 0 64 24"
                  preserveAspectRatio="none"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={m.value === 'cr' ? 3 : 1.6}
                  className={
                    active
                      ? 'text-[#efb079]'
                      : 'text-[#fbeee3]/40 group-hover:text-[#fbeee3]/65'
                  }
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path d={modeGlyphPath(m.value)} />
                </svg>
              </span>
              <span className="min-w-0 max-w-full">
                <span
                  className={`block break-words text-[15px] font-semibold leading-tight ${active ? 'text-[#fff4ea]' : 'text-[#fbeee3]/85'}`}
                >
                  {t(`tonalMasker:${m.value}`)}
                </span>
                <span
                  className={`cap-label mt-1 block ${active ? 'text-[#efb079]' : 'text-[#fbeee3]/50'}`}
                >
                  {m.tag}
                </span>
              </span>
            </button>
          );
        })}
      </ModuleGrid>
      <p className="border-t border-[#fbeee3]/[0.09] px-4 py-2.5 text-[13px] leading-relaxed text-[#fbeee3]/70 sm:px-5">
        {t(`tonalMasker:${modulationType}Short`)}
      </p>
    </div>
  );

  /* ---------- konsol: ana ayarlar ---------- */
  const mainRow = (
    <ModuleGrid className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
      <Module
        icon={Volume2}
        label={t('tonalMasker:volume')}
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
          label={t('tonalMasker:volume')}
          testId="slider-volume"
        />
      </Module>

      <Module
        icon={AudioWaveform}
        label={t('tonalMasker:baseFrequency')}
        value={
          // Elle yazılabilir: kaydırıcıyla belirli bir perdeye denk getirmek zor
          <span data-testid="text-frequency">
            <ValueInput
              value={frequency}
              onChange={raw => {
                const parsed = parseInt(raw, 10);
                if (!Number.isNaN(parsed) && parsed >= 50 && parsed <= 20000)
                  setFreq(parsed);
              }}
              min={50}
              max={20000}
              step={10}
              unit="Hz"
              label={t('tonalMasker:baseFrequency')}
              testId="input-frequency"
            />
          </span>
        }
      >
        <ConsoleSlider
          value={frequency}
          onChange={setFreq}
          min={50}
          max={20000}
          step={10}
          label={t('tonalMasker:baseFrequency')}
          testId="slider-frequency"
        />
      </Module>

      <Module icon={Ear} label={t('tonalMasker:earSelection')}>
        <Segmented
          value={earSelection}
          onChange={setEarSelection}
          testIdPrefix="button-ear"
          options={(['left', 'both', 'right'] as const).map(e => ({
            value: e,
            label: t(`tools:${e}`),
          }))}
        />
      </Module>

      <Module
        icon={AudioLines}
        label={
          <>
            {t('tonalMasker:waveform')}{' '}
            <span className="ml-1 font-normal text-[#efb079]">
              {t(`tools:waveforms.${waveform}`)}
            </span>
          </>
        }
      >
        <div
          className="grid grid-cols-6 gap-1.5"
          role="radiogroup"
          aria-label={t('tonalMasker:waveform')}
        >
          {WAVES.map(w => {
            const active = waveform === w;
            return (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={t(`tools:waveforms.${w}`)}
                title={t(`tools:waveforms.${w}`)}
                onClick={() => setWaveform(w)}
                className={`grid h-8 place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
                  active
                    ? 'border-[#efb079] bg-[#efb079]/15 text-[#efb079]'
                    : 'border-[#fbeee3]/15 text-[#fbeee3]/55 hover:border-[#fbeee3]/35 hover:text-[#fbeee3]'
                }`}
                data-testid={`button-waveform-${w}`}
              >
                <svg
                  width="28"
                  height="16"
                  viewBox="0 0 28 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={waveGlyphPath(w)} />
                </svg>
              </button>
            );
          })}
        </div>
      </Module>
    </ModuleGrid>
  );

  /* ---------- konsol: biçime özel ayarlar ---------- */
  const crRow = (
    <>
      <ModuleGrid className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
        <Module
          icon={MoveHorizontal}
          label={t('tonalMasker:frequencySpread')}
          value={
            <>
              {crFrequencySpread}
              <Unit>%</Unit>
            </>
          }
        >
          <ConsoleSlider
            value={crFrequencySpread}
            onChange={setCrFrequencySpread}
            min={1}
            max={50}
            step={1}
            label={t('tonalMasker:frequencySpread')}
            zone={{ from: 20, to: 30, text: t('tonalMasker:recommended') }}
            testId="slider-cr-frequency-spread"
          />
        </Module>

        <Module
          icon={ArrowUpToLine}
          label={t('tonalMasker:crCeiling')}
          value={
            <ValueInput
              value={crCeiling || ''}
              placeholder={t('tonalMasker:ceilingOff')}
              onChange={raw => {
                const parsed = parseInt(raw, 10);
                if (Number.isNaN(parsed)) setCrCeiling(0);
                else if (parsed >= 500 && parsed <= 20000) setCrCeiling(parsed);
              }}
              min={500}
              max={20000}
              step={50}
              unit="Hz"
              label={t('tonalMasker:crCeiling')}
              testId="input-cr-ceiling"
            />
          }
        >
          <p className="text-[12px] leading-snug text-[#fbeee3]/60">
            {t('tonalMasker:ceilingHint')}
          </p>
        </Module>

        <Module
          icon={Timer}
          label={t('tonalMasker:toneDuration')}
          value={
            <>
              {crToneDuration}
              <Unit>ms</Unit>
            </>
          }
        >
          <ConsoleSlider
            value={crToneDuration}
            onChange={setCrToneDuration}
            min={50}
            max={1000}
            step={10}
            label={t('tonalMasker:toneDuration')}
            testId="slider-cr-tone-duration"
          />
        </Module>

        <Module
          icon={Hourglass}
          label={t('tonalMasker:gapDuration')}
          value={
            <>
              {crGapDuration}
              <Unit>ms</Unit>
            </>
          }
        >
          <ConsoleSlider
            value={crGapDuration}
            onChange={setCrGapDuration}
            min={0}
            max={500}
            step={10}
            label={t('tonalMasker:gapDuration')}
            testId="slider-cr-gap-duration"
          />
        </Module>

        <Module icon={Coffee} label={t('tonalMasker:crRestPeriods')}>
          <Segmented
            value={crRestPeriods ? 'on' : 'off'}
            onChange={v => setCrRestPeriods(v === 'on')}
            testIdPrefix="button-cr-rest"
            options={[
              { value: 'on', label: t('tonalMasker:onShort') },
              { value: 'off', label: t('tonalMasker:ceilingOff') },
            ]}
          />
        </Module>
      </ModuleGrid>
      {/* Çalınan tonlar. Görünmezse duyma alanının dışına düşen bir set,
          işe yarayanla aynı görünür. */}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-[#fbeee3]/[0.09] px-4 py-2.5 sm:px-5">
        <span className="cap-label text-[#fbeee3]/55">
          {t('tonalMasker:crTones')}
        </span>
        <span
          className="tabular text-[15px] text-[#fff4ea]"
          data-testid="text-cr-tones"
        >
          {crTones.join(' · ')} Hz
        </span>
      </div>
    </>
  );

  const amRow = (
    <>
      <ModuleGrid className="grid-cols-1 sm:grid-cols-3">
        <Module
          icon={Gauge}
          label={t('tonalMasker:modulationRate')}
          value={
            <>
              {modulationRate.toFixed(1)}
              <Unit>Hz</Unit>
            </>
          }
        >
          <ConsoleSlider
            value={modulationRate}
            onChange={setModulationRate}
            min={0.1}
            max={10}
            step={0.1}
            label={t('tonalMasker:modulationRate')}
            testId="slider-modulation-rate"
          />
        </Module>
        <Module
          icon={ChevronsUpDown}
          label={t('tonalMasker:modulationDepth')}
          value={
            <>
              {modulationDepth}
              <Unit>%</Unit>
            </>
          }
        >
          <ConsoleSlider
            value={modulationDepth}
            onChange={setModulationDepth}
            min={0}
            max={100}
            step={1}
            label={t('tonalMasker:modulationDepth')}
            testId="slider-modulation-depth"
          />
        </Module>
        <Module icon={Shuffle} label={t('tonalMasker:randomizedModulation')}>
          <Segmented
            value={randomizeModulation ? 'on' : 'off'}
            onChange={v => setRandomizeModulation(v === 'on')}
            options={[
              { value: 'on', label: t('tonalMasker:onShort') },
              { value: 'off', label: t('tonalMasker:ceilingOff') },
            ]}
          />
        </Module>
      </ModuleGrid>
      {randomizeModulation && (
        <ModuleGrid className="grid-cols-1 border-t border-[#fbeee3]/[0.09] sm:grid-cols-3">
          <Module
            label={t('tonalMasker:modulationRateRange')}
            value={
              <span className="text-[22px]">
                {t('tonalMasker:modulationRateRangeValue', {
                  min: modulationRateRange[0].toFixed(1),
                  max: modulationRateRange[1].toFixed(1),
                })}
              </span>
            }
          >
            <ConsoleSlider
              value={modulationRateRange[0]}
              onChange={v =>
                setModulationRateRange([
                  Math.min(v, modulationRateRange[1]),
                  modulationRateRange[1],
                ])
              }
              min={0.1}
              max={5}
              step={0.1}
              label={`${t('tonalMasker:modulationRateRange')} min`}
            />
            <ConsoleSlider
              value={modulationRateRange[1]}
              onChange={v =>
                setModulationRateRange([
                  modulationRateRange[0],
                  Math.max(v, modulationRateRange[0]),
                ])
              }
              min={0.1}
              max={5}
              step={0.1}
              label={`${t('tonalMasker:modulationRateRange')} max`}
            />
          </Module>
          <Module
            label={t('tonalMasker:modulationDepthRange')}
            value={
              <span className="text-[22px]">
                {t('tonalMasker:modulationDepthRangeValue', {
                  min: modulationDepthRange[0],
                  max: modulationDepthRange[1],
                })}
              </span>
            }
          >
            <ConsoleSlider
              value={modulationDepthRange[0]}
              onChange={v =>
                setModulationDepthRange([
                  Math.min(v, modulationDepthRange[1]),
                  modulationDepthRange[1],
                ])
              }
              min={0}
              max={100}
              step={1}
              label={`${t('tonalMasker:modulationDepthRange')} min`}
            />
            <ConsoleSlider
              value={modulationDepthRange[1]}
              onChange={v =>
                setModulationDepthRange([
                  modulationDepthRange[0],
                  Math.max(v, modulationDepthRange[0]),
                ])
              }
              min={0}
              max={100}
              step={1}
              label={`${t('tonalMasker:modulationDepthRange')} max`}
            />
          </Module>
          <Module
            label={t('tonalMasker:randomizationInterval')}
            value={
              <>
                {randomizationInterval / 1000}
                <Unit>s</Unit>
              </>
            }
          >
            <ConsoleSlider
              value={randomizationInterval}
              onChange={setRandomizationInterval}
              min={1000}
              max={10000}
              step={500}
              label={t('tonalMasker:randomizationInterval')}
            />
          </Module>
        </ModuleGrid>
      )}
    </>
  );

  /* ---------- konsol: arka plan ---------- */
  const backgroundRow = (
    <ModuleGrid
      className={`grid-cols-1 ${backgroundSound !== 'none' ? 'lg:grid-cols-[3fr_1fr]' : ''}`}
    >
      <Module icon={Trees} label={t('tonalMasker:backgroundSound')}>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {BACKGROUNDS.map(sound => {
            const active = backgroundSound === sound;
            return (
              <button
                key={sound}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setBackgroundSound(sound)}
                className={`cap-label rounded-full border px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
                  active
                    ? 'border-[#fff4ea] bg-[#fff4ea] text-[#3a1c2a]'
                    : 'border-[#fbeee3]/20 text-[#fbeee3]/70 hover:border-[#fbeee3]/40 hover:text-white'
                }`}
              >
                {t(`tonalMasker:${sound}`)}
              </button>
            );
          })}
        </div>
      </Module>
      {backgroundSound !== 'none' && (
        <Module
          icon={Volume1}
          label={t('tonalMasker:backgroundVolume')}
          value={
            <>
              {backgroundVolume}
              <Unit>%</Unit>
            </>
          }
        >
          <ConsoleSlider
            value={backgroundVolume}
            onChange={setBackgroundVolume}
            min={0}
            max={100}
            step={1}
            label={t('tonalMasker:backgroundVolume')}
          />
        </Module>
      )}
    </ModuleGrid>
  );

  const meta = [
    t(`tonalMasker:${modulationType}`),
    t(`tools:${earSelection}`),
    `${t('tonalMasker:volume')} ${volume}%`,
  ].join(' · ');

  return (
    <>
      <SEO pageName="tonalMasker" path="/tonal-masker" />

      <TonalBand
        frequency={frequency}
        tones={isCR ? crTones : [frequency]}
        ceiling={isCR ? crCeiling : 0}
        mode={modulationType}
        isPlaying={audioEngine.isPlaying}
        modulationRate={modulationRate}
        getActiveTone={audioEngine.getActiveCRTone}
        title={t('tonalMasker:title')}
        meta={meta}
        pitchLabel={t('tonalMasker:bandPitch')}
        ceilingLabel={t('tonalMasker:bandCeiling')}
        playLabel={t('common:play')}
        pauseLabel={t('common:pause')}
        onPlay={handlePlay}
      />

      {/* Konsol bandın krem renkli alt kenarına biner: masada duran bir cihaz */}
      <div className="relative z-[3] mx-auto -mt-12 max-w-5xl px-4 pb-16 sm:px-6">
        <Console>
          {!hasFrequency && (
            <div className="flex flex-col gap-3 border-b border-[#fbeee3]/[0.09] bg-[#e27b5c]/[0.12] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <div className="font-semibold text-[#fff4ea]">
                  {t('tonalMasker:findFrequencyFirst')}
                </div>
                <p className="mt-0.5 text-[13.5px] text-[#fbeee3]/70">
                  {t('tonalMasker:findFrequencyFirstText')}
                </p>
              </div>
              <Link
                href="/frequency-finder"
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-[#fff4ea] px-5 text-[14px] font-semibold text-[#3a1c2a] hover:bg-white"
              >
                {t('tonalMasker:findFrequencyLink')}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}

          {mainRow}

          <div className="border-t border-[#fbeee3]/[0.09]">{modeRow}</div>

          <div className="border-t border-[#fbeee3]/[0.09]">
            {isCR ? crRow : amRow}
          </div>

          <div className="border-t border-[#fbeee3]/[0.09]">
            {backgroundRow}
          </div>

          <p className="flex items-start gap-2.5 border-t border-[#fbeee3]/[0.09] px-4 py-2.5 text-[13px] text-[#fbeee3]/70 sm:px-5">
            <span
              className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#efb079]"
              aria-hidden="true"
            />
            {t('tonalMasker:volumeHint')}
          </p>
        </Console>

        {/* Arka plan bilgisi: ayar değil, okuma. Kapalı duruyor. */}
        <details className="group mt-14 border-t pt-6">
          <summary className="flex cursor-pointer list-none items-center justify-between font-display text-xl font-semibold tracking-tight">
            {t('tonalMasker:aboutNeuromodulation')}
            <ChevronRight
              className="h-5 w-5 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-5 max-w-3xl space-y-5 text-[15px] leading-relaxed text-muted-foreground">
            <p>{t('tonalMasker:description')}</p>
            <p>{t('tonalMasker:aboutNeuromodulationText')}</p>
            <div>
              <h3 className="mb-2 font-semibold text-foreground">
                {t('tonalMasker:usageTipsTitle')}
              </h3>
              <ul className="list-disc space-y-1 pl-5">
                <li>{t('tonalMasker:usageTipComfortableVolume')}</li>
                <li>{t('tonalMasker:usageTipStartLowerRates')}</li>
                <li>{t('tonalMasker:usageTipCrDefaults')}</li>
                <li>{t('tonalMasker:usageTipDuration')}</li>
                <li>{t('tonalMasker:usageTipPatience')}</li>
              </ul>
            </div>
            <p className="border-t pt-4 text-sm">
              <strong className="text-foreground">
                {t('tonalMasker:noteLabel')}
              </strong>{' '}
              {t('tonalMasker:noteText')}
            </p>
          </div>
        </details>
      </div>
    </>
  );
}
