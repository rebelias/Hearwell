import { useState, useEffect } from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';
import {
  Play,
  Pause,
  Download,
  ChevronRight,
  Volume2,
  Palette,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useNoiseGenerator, NoiseColor } from '@/hooks/useNoiseGenerator';
import { exportAudioAsWav, downloadBlob } from '@/lib/audioExport';
import { createNoiseBuffer } from '@/lib/noiseUtils';
import { useTranslation } from 'react-i18next';
import SEO from '@/components/SEO';
import SpectrumBand, { type SpectrumColumn } from '@/components/SpectrumBand';
import {
  Console,
  ModuleGrid,
  Module,
  Unit,
  ConsoleSlider,
  CONSOLE_BG,
} from '@/components/ConsoleControls';

const FREQS = ['32', '64', '125', '250', '500', '1k', '2k', '4k'];

const PRESETS: Array<{ color: NoiseColor; values: number[] }> = [
  { color: 'white', values: [50, 50, 50, 50, 50, 50, 50, 50] },
  { color: 'pink', values: [70, 65, 60, 55, 50, 45, 40, 35] },
  { color: 'brown', values: [80, 70, 60, 50, 40, 30, 20, 10] },
  { color: 'violet', values: [30, 35, 40, 45, 50, 55, 60, 70] },
  { color: 'blue', values: [35, 40, 45, 50, 55, 60, 65, 70] },
  { color: 'grey', values: [50, 45, 50, 45, 50, 45, 50, 45] },
];

// Bant yüksekliği ve sürgü alanı, piksel. Sütunun ışığı sürgünün durduğu
// yerden başlar: sürgü yukarı = o bant daha yüksek = daha çok ışık.
const BAND_H = 340;
const FADER_TOP = 128;
const FADER_BOTTOM = 72;

export default function NoiseGenerator() {
  const { t } = useTranslation(['noiseGenerator', 'common', 'tools']);
  const [eqValues, setEqValues] = useState([50, 50, 50, 50, 50, 50, 50, 50]);
  const [selectedPreset, setSelectedPreset] = useState<NoiseColor | null>(
    'white'
  );
  const [noiseColor, setNoiseColor] = useState<NoiseColor>('white');
  const [volume, setVolume] = useState(() => {
    const saved = parseInt(
      localStorage.getItem('noise-generator-volume') || '',
      10
    );
    return saved >= 0 && saved <= 100 ? saved : 30;
  });
  const { toast } = useToast();
  const noiseEngine = useNoiseGenerator();

  const applyPreset = (preset: (typeof PRESETS)[0]) => {
    setEqValues(preset.values);
    setNoiseColor(preset.color);
    setSelectedPreset(preset.color);
    if (noiseEngine.isPlaying) {
      noiseEngine.stop();
      setTimeout(
        () => noiseEngine.play(preset.values, preset.color, volume),
        50
      );
    }
  };

  const handleEqChange = (index: number, value: number) => {
    const newValues = [...eqValues];
    newValues[index] = value;
    setEqValues(newValues);
    setSelectedPreset(null);
    noiseEngine.updateEqualizer(newValues);
  };

  useEffect(() => {
    if (noiseEngine.isPlaying) {
      noiseEngine.stop();
      setTimeout(() => noiseEngine.play(eqValues, noiseColor, volume), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noiseColor]);

  useEffect(() => {
    localStorage.setItem('noise-generator-volume', String(volume));
    if (noiseEngine.isPlaying) noiseEngine.updateVolume(volume);
  }, [volume, noiseEngine]);

  const togglePlay = () => {
    if (noiseEngine.isPlaying) noiseEngine.stop();
    else noiseEngine.play(eqValues, noiseColor, volume);
  };

  const handleDownload = async () => {
    try {
      const duration = 30;
      const blob = await exportAudioAsWav(duration, offlineCtx => {
        const noiseBuffer = createNoiseBuffer(offlineCtx, noiseColor);
        const noiseNode = offlineCtx.createBufferSource();
        noiseNode.buffer = noiseBuffer;
        noiseNode.loop = true;

        const gainNode = offlineCtx.createGain();
        gainNode.gain.value = 0.3;

        const frequencies = [32, 64, 125, 250, 500, 1000, 2000, 4000];
        let currentNode: AudioNode = noiseNode;
        frequencies.forEach((freq, index) => {
          const filter = offlineCtx.createBiquadFilter();
          filter.type = 'peaking';
          filter.frequency.value = freq;
          filter.Q.value = 1.0;
          filter.gain.value = (eqValues[index] - 50) * 0.24;
          currentNode.connect(filter);
          currentNode = filter;
        });
        currentNode.connect(gainNode);
        gainNode.connect(offlineCtx.destination);
        noiseNode.start(0);
      });

      const filename = `noise-${noiseColor}-${new Date().toISOString().split('T')[0]}.wav`;
      downloadBlob(blob, filename);
      toast({
        title: t('noiseGenerator:audioDownloaded'),
        description: t('noiseGenerator:audioDownloadedDesc', {
          color: t(`tools:${noiseColor}`),
        }),
      });
    } catch {
      toast({
        title: t('noiseGenerator:downloadFailed'),
        description: t('noiseGenerator:downloadFailedDesc'),
        variant: 'destructive',
      });
    }
  };

  const faderSpan = BAND_H - FADER_TOP - FADER_BOTTOM;
  const columns: SpectrumColumn[] = eqValues.map((v, i) => {
    const y = BAND_H - FADER_BOTTOM - (v / 100) * faderSpan;
    return {
      start: Math.round((y / BAND_H) * 100),
      label: FREQS[i],
      state: noiseEngine.isPlaying ? 'tone' : 'idle',
    };
  });

  const colorName = selectedPreset
    ? t(`tools:${selectedPreset}`)
    : t('noiseGenerator:custom');

  return (
    <>
      <SEO pageName="noiseGenerator" path="/noise-generator" />

      <SpectrumBand
        columns={columns}
        className="labels-raised"
        style={{ height: BAND_H }}
        data-testid="noise-band"
      >
        {/* Her sütun bir ekolayzer sürgüsü */}
        <div
          className="absolute inset-x-0 z-[3] flex"
          style={{ top: FADER_TOP, bottom: FADER_BOTTOM }}
        >
          {eqValues.map((v, i) => (
            <div key={FREQS[i]} className="flex flex-1 justify-center">
              <SliderPrimitive.Root
                orientation="vertical"
                value={[v]}
                onValueChange={([nv]) => handleEqChange(i, nv)}
                min={0}
                max={100}
                step={1}
                aria-label={`${t('noiseGenerator:eqLabel')} ${FREQS[i]} Hz`}
                className="group relative flex h-full w-full touch-none select-none flex-col items-center"
                data-testid={`slider-eq-${FREQS[i]}`}
              >
                <SliderPrimitive.Track className="relative w-full grow">
                  <SliderPrimitive.Range className="absolute w-full" />
                </SliderPrimitive.Track>
                <SliderPrimitive.Thumb className="block h-[6px] w-12 cursor-ns-resize rounded-full bg-[#fff4ea] shadow-[0_0_0_4px_rgba(255,244,234,0.15),0_2px_8px_rgba(58,28,42,0.4)] transition-transform hover:scale-x-110 focus-visible:outline-none focus-visible:shadow-[0_0_0_6px_rgba(239,176,121,0.45)]" />
              </SliderPrimitive.Root>
            </div>
          ))}
        </div>

        <div className="relative z-[2] mx-auto max-w-5xl px-4 pt-5 sm:px-6">
          <h1 className="cap-label text-[#fbeee3]/85" data-testid="page-title">
            {t('noiseGenerator:title')}
          </h1>
          <div className="relative z-[4] mt-5 flex items-center gap-5 sm:gap-7">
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
                {colorName}
              </div>
              <div className="cap-label mt-2.5 text-[#fbeee3]/85">
                {t('noiseGenerator:noiseWord')} · {t('noiseGenerator:volume')}{' '}
                {volume}%
              </div>
            </div>
          </div>
        </div>
      </SpectrumBand>

      <div className="relative z-[5] mx-auto -mt-12 max-w-5xl px-4 pb-16 sm:px-6">
        <Console>
          <ModuleGrid className="grid-cols-1 sm:grid-cols-[1fr_2fr_auto]">
            <Module
              icon={Volume2}
              label={t('noiseGenerator:volume')}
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
                label={t('noiseGenerator:volume')}
                testId="slider-volume"
              />
            </Module>

            <Module icon={Palette} label={t('noiseGenerator:color')}>
              <div className="flex flex-wrap gap-1.5" role="radiogroup">
                {PRESETS.map(p => {
                  const active = selectedPreset === p.color;
                  return (
                    <button
                      key={p.color}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => applyPreset(p)}
                      className={`cap-label rounded-full border px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
                        active
                          ? 'border-[#fff4ea] bg-[#fff4ea] text-[#3a1c2a]'
                          : 'border-[#fbeee3]/20 text-[#fbeee3]/75 hover:border-[#fbeee3]/40 hover:text-white'
                      }`}
                      data-testid={`button-preset-${p.color}`}
                    >
                      {t(`tools:${p.color}`)}
                    </button>
                  );
                })}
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
                {t('noiseGenerator:download')}{' '}
                <span className="tabular text-[12px] font-normal opacity-70">
                  30 s WAV
                </span>
              </button>
            </div>
          </ModuleGrid>

          <p className="flex items-start gap-2.5 border-t border-[#fbeee3]/[0.09] px-4 py-2.5 text-[13px] text-[#fbeee3]/70 sm:px-5">
            <span
              className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#efb079]"
              aria-hidden="true"
            />
            {t('noiseGenerator:howTo')}
          </p>
        </Console>

        <details className="group mt-14 border-t pt-6">
          <summary className="flex cursor-pointer list-none items-center justify-between font-display text-xl font-semibold tracking-tight">
            {t('noiseGenerator:aboutColoredNoise')}
            <ChevronRight
              className="h-5 w-5 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-5 max-w-3xl space-y-3 text-[15px] leading-relaxed text-muted-foreground">
            <p>{t('noiseGenerator:aboutColoredNoiseText1')}</p>
            <p>{t('noiseGenerator:aboutColoredNoiseText2')}</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>{t('noiseGenerator:presetTooltipWhite')}</li>
              <li>{t('noiseGenerator:presetTooltipPink')}</li>
              <li>{t('noiseGenerator:presetTooltipBrown')}</li>
              <li>{t('noiseGenerator:presetTooltipVioletBlue')}</li>
              <li>{t('noiseGenerator:presetTooltipGrey')}</li>
            </ul>
          </div>
        </details>
      </div>
    </>
  );
}
