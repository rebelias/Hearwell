import { useState, useEffect } from 'react';
import { Link } from 'wouter';
import {
  Play,
  Pause,
  Copy,
  Share2,
  Check,
  ChevronRight,
  Volume2,
  AudioWaveform,
  AudioLines,
  Ear,
  SlidersHorizontal,
} from 'lucide-react';
import type { WaveformType } from '@/components/WaveformSelector';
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
  waveGlyphPath,
} from '@/components/ConsoleControls';
import { useToast } from '@/hooks/use-toast';
import { useAudioEngine, type EarSelection } from '@/hooks/useAudioEngine';
import { useTranslation } from 'react-i18next';
import SEO from '@/components/SEO';

const WAVES: WaveformType[] = [
  'sine',
  'square',
  'triangle',
  'sawtooth',
  'filtered',
  'noise',
];

// Üçte bir oktav aralıklı sütunlar, 100 Hz ile 16 kHz arası
const BAND_LO = 100;
const BAND_STEPS_PER_OCT = 3;
const BAND_COLUMNS = 22;

const clampFreq = (f: number) => Math.max(50, Math.min(20000, Math.round(f)));

export default function FrequencyFinder() {
  const { t } = useTranslation([
    'frequencyFinder',
    'tonalMasker',
    'common',
    'tools',
    'navigation',
  ]);
  const [frequency, setFrequency] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const freq = params.get('freq');
    if (freq) {
      const parsedFreq = parseInt(freq, 10);
      if (parsedFreq >= 50 && parsedFreq <= 20000) {
        return parsedFreq;
      }
    }
    // Daha önce kaydedilmiş bir perde varsa oradan devam et
    const saved = parseInt(
      localStorage.getItem('tinnitus-frequency') || '',
      10
    );
    return saved >= 50 && saved <= 20000 ? saved : 1000;
  });

  const [waveform, setWaveform] = useState<WaveformType>(() => {
    const params = new URLSearchParams(window.location.search);
    const wave = params.get('wave');
    if (
      wave &&
      ['sine', 'square', 'triangle', 'sawtooth', 'filtered', 'noise'].includes(
        wave
      )
    ) {
      return wave as WaveformType;
    }
    return 'sine';
  });

  const [earSelection, setEarSelection] = useState<EarSelection>(() => {
    const params = new URLSearchParams(window.location.search);
    const ear = params.get('ear');
    if (ear === 'left' || ear === 'right' || ear === 'both') {
      return ear;
    }
    const stored = localStorage.getItem('frequency-finder-ear');
    if (stored === 'left' || stored === 'right' || stored === 'both') {
      return stored;
    }
    return 'both';
  });

  // Eskiden ses sabit %50'de çalıyordu ve kısmanın yolu yoktu. Yüksek
  // frekanslarda bu rahatsız edici olabilir; kısık başlıyor ve hatırlanıyor.
  const [volume, setVolume] = useState(() => {
    const saved = parseInt(
      localStorage.getItem('frequency-finder-volume') || '',
      10
    );
    return saved >= 0 && saved <= 100 ? saved : 20;
  });

  const [saved, setSaved] = useState(false);
  const { toast } = useToast();

  const audioEngine = useAudioEngine({
    frequency,
    waveform,
    volume,
    earSelection,
  });

  useEffect(() => {
    audioEngine.updateFrequency(frequency);
  }, [frequency]);

  // Perde değişince "kaydedildi" durumu düşer
  const changeFrequency = (next: number | ((f: number) => number)) => {
    setFrequency(next);
    setSaved(false);
  };

  useEffect(() => {
    audioEngine.updateWaveform(waveform);
  }, [waveform]);

  useEffect(() => {
    audioEngine.updateVolume(volume);
    localStorage.setItem('frequency-finder-volume', String(volume));
  }, [volume]);

  useEffect(() => {
    audioEngine.updateEarSelection(earSelection);
    localStorage.setItem('frequency-finder-ear', earSelection);
  }, [earSelection]);

  // Perdeyi kaydetmek eskiden yalnızca "kopyala" ya da "paylaş" ile, yan etki
  // olarak oluyordu. Artık açık bir düğmesi var.
  const handleSave = () => {
    localStorage.setItem('tinnitus-frequency', frequency.toString());
    setSaved(true);
  };

  const handleCopySettings = () => {
    const earLabel = t(
      earSelection === 'both'
        ? 'frequencyFinder:earLabelBoth'
        : earSelection === 'left'
          ? 'frequencyFinder:earLabelLeft'
          : 'frequencyFinder:earLabelRight'
    );
    const settings = `Frequency: ${frequency}Hz, Waveform: ${waveform}, Ear: ${earLabel}`;
    navigator.clipboard.writeText(settings);
    localStorage.setItem('tinnitus-frequency', frequency.toString());
    toast({
      title: t('frequencyFinder:settingsCopied'),
      description: t('frequencyFinder:settingsCopiedDesc'),
    });
  };

  const handleShare = () => {
    const url = `${window.location.origin}/frequency-finder?freq=${frequency}&wave=${waveform}&ear=${earSelection}`;
    navigator.clipboard.writeText(url);
    localStorage.setItem('tinnitus-frequency', frequency.toString());
    toast({
      title: t('frequencyFinder:linkCopied'),
      description: t('frequencyFinder:linkCopiedDesc'),
    });
  };

  /* ---------- band: tüm duyma aralığı, seçili perde yanıyor ---------- */
  const hiBand = BAND_LO * 2 ** (BAND_COLUMNS / BAND_STEPS_PER_OCT);
  const centers = Array.from(
    { length: BAND_COLUMNS },
    (_, k) => BAND_LO * 2 ** ((k + 0.5) / BAND_STEPS_PER_OCT)
  );
  let activeCol = 0;
  centers.forEach((c, k) => {
    if (
      Math.abs(Math.log(c / frequency)) <
      Math.abs(Math.log(centers[activeCol] / frequency))
    )
      activeCol = k;
  });
  const columns: SpectrumColumn[] = centers.map((c, k) => ({
    start: Math.round(26 + 12 * Math.sin(k * 0.7) + Math.abs(k - 11) * 0.8),
    label: k % 3 === 1 ? shortHz(c) : undefined,
    state:
      k === activeCol ? (audioEngine.isPlaying ? 'pulse' : 'tone') : 'muted',
    pulseSec: 1.6,
  }));
  const pos = Math.max(
    0,
    Math.min(
      100,
      (Math.log(frequency / BAND_LO) / Math.log(hiBand / BAND_LO)) * 100
    )
  );

  const earLabel = t(`tools:${earSelection}`);

  return (
    <>
      <SEO pageName="frequencyFinder" path="/frequency-finder" />

      <SpectrumBand
        columns={columns}
        markers={[
          {
            left: pos,
            kind: 'line',
            side: pos > 70 ? 'left' : 'right',
            top: 150,
            label: (
              <>
                {t('frequencyFinder:bandPitch')}
                <br />
                {frequency} Hz
              </>
            ),
          },
        ]}
        className="labels-raised h-[300px]"
        data-testid="finder-band"
      >
        <div className="relative z-[2] mx-auto max-w-5xl px-4 pt-5 sm:px-6">
          <h1 className="cap-label text-[#fbeee3]/85" data-testid="page-title">
            {t('frequencyFinder:title')}
          </h1>
          <div className="mt-5 flex items-center gap-5 sm:gap-7">
            <button
              type="button"
              onClick={audioEngine.toggle}
              aria-label={
                audioEngine.isPlaying ? t('common:pause') : t('common:play')
              }
              title={
                audioEngine.isPlaying ? t('common:pause') : t('common:play')
              }
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[#fff0e6]/60 bg-[#fff0e6]/10 text-white transition-colors hover:bg-[#fff0e6]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              data-testid="button-play-pause"
            >
              {audioEngine.isPlaying ? (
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
              <div className="cap-label mt-2.5 text-[#fbeee3]/85">
                {t(`tools:waveforms.${waveform}`)} · {earLabel} ·{' '}
                {t('frequencyFinder:volume')} {volume}%
              </div>
            </div>
          </div>
        </div>
      </SpectrumBand>

      <div className="relative z-[3] mx-auto -mt-12 max-w-5xl px-4 pb-16 sm:px-6">
        <Console>
          <ModuleGrid className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr]">
            <Module
              icon={Volume2}
              label={t('frequencyFinder:volume')}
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
                label={t('frequencyFinder:volume')}
                testId="slider-volume"
              />
            </Module>

            <Module
              icon={AudioWaveform}
              label={t('frequencyFinder:bandPitch')}
              value={
                <span data-testid="text-frequency">
                  <ValueInput
                    value={frequency}
                    onChange={raw => {
                      const parsed = parseInt(raw, 10);
                      if (
                        !Number.isNaN(parsed) &&
                        parsed >= 50 &&
                        parsed <= 20000
                      )
                        changeFrequency(parsed);
                    }}
                    min={50}
                    max={20000}
                    step={10}
                    unit="Hz"
                    label={t('frequencyFinder:bandPitch')}
                    testId="input-frequency"
                  />
                </span>
              }
            >
              <ConsoleSlider
                value={frequency}
                onChange={changeFrequency}
                min={50}
                max={20000}
                step={10}
                label={t('frequencyFinder:bandPitch')}
                testId="slider-frequency"
              />
            </Module>

            {/* Kaydırıcı 50-20000 Hz; belirli bir perdeye denk getirmek için
                küçük adımlar şart */}
            <Module
              icon={SlidersHorizontal}
              label={t('frequencyFinder:fineTune')}
            >
              <div className="grid grid-cols-4 gap-1.5">
                {[-50, -10, 10, 50].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => changeFrequency(f => clampFreq(f + d))}
                    className="tabular h-8 rounded-md border border-[#fbeee3]/15 text-[13px] text-[#fbeee3]/80 transition-colors hover:border-[#efb079] hover:text-[#fff4ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079]"
                    data-testid={`button-fine-${d}`}
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>
            </Module>
          </ModuleGrid>

          <ModuleGrid className="grid-cols-1 border-t border-[#fbeee3]/[0.09] sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr]">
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

            {/* Asıl eylem: perdeyi kaydet. Ton Maskesi buradan okur. */}
            <div
              className="flex flex-col justify-center gap-2 px-4 py-3"
              style={{ background: '#331827' }}
            >
              <button
                type="button"
                onClick={handleSave}
                className={`inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
                  saved
                    ? 'bg-[#efb079]/20 text-[#efb079]'
                    : 'bg-[#e27b5c] text-[#2a120c] hover:bg-[#efb079]'
                }`}
                data-testid="button-save-pitch"
              >
                {saved && <Check className="h-4 w-4" aria-hidden="true" />}
                {t('frequencyFinder:savePitch')}
              </button>
              <div className="flex justify-center gap-4">
                <button
                  type="button"
                  onClick={handleCopySettings}
                  className="inline-flex items-center gap-1.5 text-[12.5px] text-[#fbeee3]/65 hover:text-white"
                  data-testid="button-copy-settings"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('frequencyFinder:copySettings')}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-1.5 text-[12.5px] text-[#fbeee3]/65 hover:text-white"
                  data-testid="button-share"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('frequencyFinder:shareLink')}
                </button>
              </div>
            </div>
          </ModuleGrid>

          {saved ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#fbeee3]/[0.09] bg-[#efb079]/[0.08] px-4 py-2.5 sm:px-5">
              <span className="text-[13px] text-[#fff4ea]">
                {t('frequencyFinder:savedPitch')}
              </span>
              <Link
                href="/tonal-masker"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#efb079] hover:text-[#fff4ea]"
              >
                {t('frequencyFinder:openMasker')}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <p className="flex items-start gap-2.5 border-t border-[#fbeee3]/[0.09] px-4 py-2.5 text-[13px] text-[#fbeee3]/70 sm:px-5">
              <span
                className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#efb079]"
                aria-hidden="true"
              />
              {t('frequencyFinder:howTo')}
            </p>
          )}
        </Console>

        <details className="group mt-14 border-t pt-6">
          <summary className="flex cursor-pointer list-none items-center justify-between font-display text-xl font-semibold tracking-tight">
            {t('frequencyFinder:aboutTool')}
            <ChevronRight
              className="h-5 w-5 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-5 max-w-3xl space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>{t('frequencyFinder:aboutToolText1')}</p>
            <p>{t('frequencyFinder:aboutToolText2')}</p>
            <p>{t('frequencyFinder:frequencyTooltip')}</p>
          </div>
        </details>
      </div>
    </>
  );
}
