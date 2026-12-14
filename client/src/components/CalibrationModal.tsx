import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Headphones, Play, Square, Volume2 } from 'lucide-react';
import { useAudiometerEngine } from '@/hooks/useAudiometerEngine';
import { useTranslation } from 'react-i18next';
import SpectrumBand, {
  shortHz,
  type SpectrumColumn,
} from '@/components/SpectrumBand';
import {
  CONSOLE_BG,
  ConsoleSlider,
  Module,
  Unit,
} from '@/components/ConsoleControls';

const BAND_HZ = [125, 250, 500, 1000, 2000, 4000, 8000, 16000];

interface CalibrationModalProps {
  open: boolean;
  onCalibrationComplete: (calibrationValue: number) => void;
}

export default function CalibrationModal({
  open,
  onCalibrationComplete,
}: CalibrationModalProps) {
  const { t } = useTranslation();
  // Initialize volume from localStorage
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('audiometer-calibration');
    return saved ? parseInt(saved, 10) : 50;
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const audioEngine = useAudiometerEngine();
  const playIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isPlayingRef = useRef(false);
  const volumeRef = useRef(volume);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const audioEngineRef = useRef(audioEngine);

  // Keep refs in sync with state/objects
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    audioEngineRef.current = audioEngine;
  }, [audioEngine]);

  const stopPlayback = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (playIntervalRef.current) {
      clearInterval(playIntervalRef.current);
      playIntervalRef.current = null;
    }
    audioEngineRef.current.stop();
    setIsPlaying(false);
    isPlayingRef.current = false;
  }, []); // No dependencies - uses refs instead

  useEffect(() => {
    // Initialize AudioContext when modal opens
    if (open && audioEngineRef.current.resumeAudioContext) {
      audioEngineRef.current.resumeAudioContext().catch(() => {
        // AudioContext initialization failed
      });
    }
  }, [open]);

  // Separate effect to handle cleanup when modal closes
  useEffect(() => {
    if (!open) {
      // Clear intervals and audio without directly calling setIsPlaying
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (playIntervalRef.current) {
        clearInterval(playIntervalRef.current);
        playIntervalRef.current = null;
      }
      audioEngineRef.current.stop();
      isPlayingRef.current = false;
    }
  }, [open]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  useEffect(() => {
    // Handle continuous playback
    if (isPlaying) {
      // Stop any currently playing tone before starting a new one
      if (playIntervalRef.current) {
        clearInterval(playIntervalRef.current);
        playIntervalRef.current = null;
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      audioEngineRef.current.stop();

      const playTone = async () => {
        // Check ref (current value) instead of closure
        if (!isPlayingRef.current) {
          return;
        }
        try {
          // Ensure AudioContext is resumed before playing (required by browsers)
          if (audioEngineRef.current.resumeAudioContext) {
            await audioEngineRef.current.resumeAudioContext();
          }
          const calibrationMultiplier = volumeRef.current / 100;
          await audioEngineRef.current.playTone(
            1000,
            40,
            'both',
            800,
            'pure',
            calibrationMultiplier
          );
        } catch {
          // If playTone fails, stop playing by clearing intervals and refs
          if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
          }
          if (playIntervalRef.current) {
            clearInterval(playIntervalRef.current);
            playIntervalRef.current = null;
          }
          audioEngineRef.current.stop();
          isPlayingRef.current = false;
          setIsPlaying(false);
        }
      };

      // Small delay to ensure previous tone is stopped and AudioContext is ready
      timeoutRef.current = setTimeout(async () => {
        if (isPlayingRef.current) {
          await playTone(); // Play immediately
          if (isPlayingRef.current) {
            playIntervalRef.current = setInterval(async () => {
              if (isPlayingRef.current) {
                await playTone();
              } else {
                if (playIntervalRef.current) {
                  clearInterval(playIntervalRef.current);
                  playIntervalRef.current = null;
                }
                audioEngineRef.current.stop();
              }
            }, 1000);
          }
        }
      }, 100);

      return () => {
        // Use refs directly in cleanup to avoid dependency issues
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        if (playIntervalRef.current) {
          clearInterval(playIntervalRef.current);
          playIntervalRef.current = null;
        }
        audioEngineRef.current.stop();
      };
    } else {
      // When isPlaying becomes false, cleanup timers and audio
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (playIntervalRef.current) {
        clearInterval(playIntervalRef.current);
        playIntervalRef.current = null;
      }
      audioEngineRef.current.stop();
    }
  }, [isPlaying]); // Removed stopPlayback from dependencies to avoid circular updates

  const handlePlay = () => {
    // Toggle state immediately - the useEffect will handle AudioContext resume and playback
    setIsPlaying(prev => !prev);
  };

  const handleSaveCalibration = () => {
    stopPlayback();
    localStorage.setItem('audiometer-calibration', volume.toString());
    localStorage.setItem('audiometer-calibrated', 'true');
    onCalibrationComplete(volume / 100);
  };

  const handleSkip = () => {
    stopPlayback();
    localStorage.setItem('audiometer-calibrated', 'false');
    onCalibrationComplete(1.0); // Default calibration offset
  };

  // The tool pages' band: one column per octave, the reference tone lit,
  // beating while it plays
  const band: SpectrumColumn[] = BAND_HZ.map((hz, k) => ({
    start: hz === 1000 ? 30 : Math.round(56 + 6 * Math.sin(k * 1.3)),
    label: shortHz(hz),
    state: hz === 1000 ? (isPlaying ? 'pulse' : 'tone') : 'muted',
    pulseSec: hz === 1000 ? 1.2 : undefined,
  }));

  return (
    <Dialog
      open={open}
      onOpenChange={isOpen => {
        // Prevent closing without completing calibration
        if (!isOpen) {
          // Only allow closing via Skip or Save buttons
          return;
        }
      }}
      modal={true}
    >
      <DialogContent
        // Closes only through Skip or Save; the corner X is hidden because it
        // did nothing. Looks like the tool pages' console.
        overlayClassName="z-[99] bg-[#1f0e17]/75"
        className="z-[100] w-[calc(100%-32px)] focus:outline-none max-h-[calc(100dvh-24px)] max-w-md gap-0 overflow-y-auto overflow-x-hidden rounded-2xl border-0 p-0 text-[#fbeee3] shadow-[0_30px_80px_-30px_rgba(31,14,23,0.85)] sm:rounded-2xl [&>button:last-child]:hidden"
        style={{ background: CONSOLE_BG }}
        onPointerDownOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => e.preventDefault()}
        onInteractOutside={e => e.preventDefault()}
        // Focus the window itself, not the play button: an outlined play
        // button on open read as already pressed
        onOpenAutoFocus={e => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <div className="px-5 pb-4 pt-5">
          <DialogTitle className="flex items-center gap-2.5 text-[22px] font-semibold leading-tight tracking-tight text-[#fff4ea]">
            <Headphones className="h-5 w-5 text-[#efb079]" strokeWidth={2} />
            {t('calibration:title')}
          </DialogTitle>
          <DialogDescription className="mt-1.5 text-[15px] leading-snug text-[#fbeee3]/75">
            {t('calibration:description')}
          </DialogDescription>
        </div>
        <SpectrumBand columns={band} className="h-[84px]" />

        <div className="space-y-4 px-5 pb-4 pt-5">
          <p className="text-[15px] leading-relaxed text-[#fbeee3]/80">
            {t('calibration:instructions')}
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handlePlay}
              aria-pressed={isPlaying}
              className="flex items-center gap-3 rounded-full border border-[#fff0e6]/50 bg-[#fff0e6]/10 py-1.5 pl-1.5 pr-5 text-[15px] font-semibold text-[#fff4ea] transition-colors hover:bg-[#fff0e6]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079]"
              data-testid="button-calibration-play"
            >
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#fff4ea] text-[#3a1c2a]">
                {isPlaying ? (
                  <Square className="h-4 w-4" fill="currentColor" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4" fill="currentColor" />
                )}
              </span>
              {isPlaying ? t('calibration:stop') : t('calibration:play')}
            </button>
            <span className="tabular ml-auto text-[26px] font-semibold leading-none tracking-tight text-[#fff4ea]">
              1000
              <span className="ml-1 text-[15px] font-medium text-[#fbeee3]/70">
                Hz
              </span>
            </span>
          </div>
        </div>

        <div className="border-t border-[#fbeee3]/10">
          <Module
            label={t('calibration:volume')}
            icon={Volume2}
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
              min={10}
              max={100}
              step={1}
              label={t('calibration:volume')}
              testId="slider-calibration-volume"
            />
          </Module>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#fbeee3]/10 px-5 py-4">
          <button
            type="button"
            onClick={handleSkip}
            className="rounded-full border border-[#fbeee3]/25 px-5 py-2.5 text-[15px] font-medium text-[#fbeee3]/85 transition-colors hover:bg-[#fbeee3]/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079]"
            data-testid="button-calibration-skip"
          >
            {t('calibration:skip')}
          </button>
          <button
            type="button"
            onClick={handleSaveCalibration}
            className="rounded-full bg-gradient-to-r from-[#e27b5c] to-[#efb079] px-6 py-2.5 text-[15px] font-semibold text-[#2a1220] transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fff4ea]"
            data-testid="button-calibration-save"
          >
            {t('calibration:save')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
