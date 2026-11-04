import { useEffect, useRef, useState } from 'react';
import { logError } from '@/lib/errorLogger';
import { createNoiseBuffer as sharedCreateNoiseBuffer } from '@/lib/noiseUtils';
export type NotchNoiseType = 'white' | 'pink' | 'brown' | 'purple' | 'grey';
export type StereoWidth = 'mono' | 'narrow' | 'normal' | 'wide';

// 10-band frequency centers (Hz) - matching myNoise approach
const BAND_FREQUENCIES = [
  60, // Sub-bass
  125, // Low Bass
  250, // Bass
  500, // High Bass
  1000, // Low Mids
  2000, // Mids
  4000, // High Mids
  8000, // Low Treble
  12000, // Treble
  16000, // High Treble
];

export type NotchEar = 'left' | 'both' | 'right';

export interface NotchedNoiseOptions {
  bandGains: number[]; // 10 values, 0-100, representing gain for each band
  noiseType: NotchNoiseType;
  volume: number; // 0-100
  stereoWidth: StereoWidth;
  /**
   * Centre of the notch in Hz, normally the listener's tinnitus pitch. The
   * method this tool is named after removes a band around that pitch; the
   * previous version cut ten fixed holes at the EQ band centres instead, the
   * same for everyone, and never looked at the pitch at all. 0 = no notch.
   */
  notchCenter?: number;
  /** Width of the notch in octaves. One octave is the usual choice. */
  notchWidthOct?: number;
  /** Which ear hears the noise. Replaces stereoWidth, which only panned right. */
  ear?: NotchEar;
}

// Four notches spread evenly across the band give a broad, even dip; a
// single biquad notch is deep only at its centre. Measured with
// getFrequencyResponse for a one-octave notch: 35-44 dB down inside the band,
// about 20 dB at its edges, 3-5 dB one octave away.
const NOTCH_STAGES = 4;
const notchStage = (center: number, widthOct: number, i: number) => {
  const w = Math.max(0.25, widthOct);
  const offset = (i - (NOTCH_STAGES - 1) / 2) * (w / NOTCH_STAGES);
  return {
    freq: Math.min(20000, Math.max(20, center * 2 ** offset)),
    q: 1.2 / w,
  };
};
const applyNotch = (
  f: BiquadFilterNode,
  center: number,
  widthOct: number,
  i: number
) => {
  if (center > 0) {
    const { freq, q } = notchStage(center, widthOct, i);
    f.type = 'notch';
    f.frequency.value = freq;
    f.Q.value = q;
  } else {
    f.type = 'allpass';
    f.frequency.value = 1000;
    f.Q.value = 0.0001;
  }
};
const earPan = (ear: NotchEar | undefined) =>
  ear === 'left' ? -1 : ear === 'right' ? 1 : 0;

export function useNotchedNoise() {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const noiseNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const pannerNodeRef = useRef<StereoPannerNode | null>(null);
  const bandFiltersRef = useRef<BiquadFilterNode[]>([]);
  const notchFiltersRef = useRef<BiquadFilterNode[]>([]);

  useEffect(() => {
    return () => {
      stop();
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  const initAudioContext = () => {
    try {
      if (!audioContextRef.current) {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        audioContextRef.current = new AudioContextClass();
      }
      return audioContextRef.current;
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to initialize AudioContext'),
        {
          hook: 'useNotchedNoise',
          operation: 'initAudioContext',
        }
      );
      throw error;
    }
  };

  const getNoiseBuffer = (type: NotchNoiseType = 'white') => {
    try {
      const ctx = audioContextRef.current;
      if (!ctx) {
        throw new Error('AudioContext not initialized');
      }
      return sharedCreateNoiseBuffer(ctx, type);
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to create noise buffer'),
        {
          hook: 'useNotchedNoise',
          operation: 'getNoiseBuffer',
          noiseType: type,
        }
      );
      throw error;
    }
  };

  const getStereoPanValue = (width: StereoWidth): number => {
    switch (width) {
      case 'mono':
        return 0;
      case 'narrow':
        return 0.3;
      case 'normal':
        return 0.5;
      case 'wide':
        return 0.7;
      default:
        return 0;
    }
  };

  const play = (options: NotchedNoiseOptions) => {
    try {
      const ctx = initAudioContext();

      if (ctx.state === 'suspended') {
        ctx.resume().catch(error => {
          logError(
            error instanceof Error
              ? error
              : new Error('Failed to resume AudioContext'),
            {
              hook: 'useNotchedNoise',
              operation: 'play',
            }
          );
        });
      }

      // Clean up existing nodes
      if (noiseNodeRef.current) {
        noiseNodeRef.current.stop();
      }
      bandFiltersRef.current.forEach(filter => filter.disconnect());
      notchFiltersRef.current.forEach(filter => filter.disconnect());
      bandFiltersRef.current = [];
      notchFiltersRef.current = [];

      // Create gain node
      if (!gainNodeRef.current) {
        gainNodeRef.current = ctx.createGain();
      }
      const normalizedVolume = options.volume / 100;
      gainNodeRef.current.gain.value = normalizedVolume * 0.3;

      // Create stereo panner
      if (!pannerNodeRef.current) {
        pannerNodeRef.current = ctx.createStereoPanner();
      }
      pannerNodeRef.current.pan.value = options.ear
        ? earPan(options.ear)
        : getStereoPanValue(options.stereoWidth);

      // Create noise source
      noiseNodeRef.current = ctx.createBufferSource();
      noiseNodeRef.current.buffer = getNoiseBuffer(options.noiseType);
      noiseNodeRef.current.loop = true;

      // Build the filter chain: noise -> band filters -> notch filters -> panner -> gain -> destination
      let currentNode: AudioNode = noiseNodeRef.current;

      // 10 band filters (peaking): the equaliser
      BAND_FREQUENCIES.forEach((freq, index) => {
        const bandFilter = ctx.createBiquadFilter();
        bandFilter.type = 'peaking';
        bandFilter.frequency.value = freq;
        bandFilter.Q.value = 1.0;
        const bandGain = (options.bandGains[index] || 50) - 50; // Convert 0-100 to -50 to +50
        bandFilter.gain.value = bandGain * 0.4; // Scale to dB

        currentNode.connect(bandFilter);
        currentNode = bandFilter;
        bandFiltersRef.current.push(bandFilter);
      });

      // The notch: a band removed around the tinnitus pitch. With no pitch
      // the stages pass everything through unchanged.
      for (let i = 0; i < NOTCH_STAGES; i++) {
        const notchFilter = ctx.createBiquadFilter();
        applyNotch(
          notchFilter,
          options.notchCenter ?? 0,
          options.notchWidthOct ?? 1,
          i
        );
        currentNode.connect(notchFilter);
        currentNode = notchFilter;
        notchFiltersRef.current.push(notchFilter);
      }

      // Connect to stereo panner and gain
      currentNode.connect(pannerNodeRef.current);
      pannerNodeRef.current.connect(gainNodeRef.current);
      gainNodeRef.current.connect(ctx.destination);

      noiseNodeRef.current.start();
      setIsPlaying(true);
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to play notched noise'),
        {
          hook: 'useNotchedNoise',
          operation: 'play',
          options,
        }
      );
      setIsPlaying(false);
      throw error;
    }
  };

  const stop = () => {
    if (noiseNodeRef.current) {
      try {
        noiseNodeRef.current.stop();
      } catch {
        // Already stopped
      }
      noiseNodeRef.current = null;
    }

    bandFiltersRef.current.forEach(filter => {
      try {
        filter.disconnect();
      } catch {
        // Already disconnected
      }
    });
    bandFiltersRef.current = [];

    notchFiltersRef.current.forEach(filter => {
      try {
        filter.disconnect();
      } catch {
        // Already disconnected
      }
    });
    notchFiltersRef.current = [];

    setIsPlaying(false);
  };

  const updateBandGains = (bandGains: number[]) => {
    try {
      if (
        bandFiltersRef.current.length > 0 &&
        isPlaying &&
        audioContextRef.current
      ) {
        const now = audioContextRef.current.currentTime;
        bandFiltersRef.current.forEach((filter, index) => {
          if (index < bandGains.length) {
            const bandGain = (bandGains[index] || 50) - 50;
            filter.gain.cancelScheduledValues(now);
            filter.gain.linearRampToValueAtTime(bandGain * 0.4, now + 0.01);
          }
        });
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to update band gains'),
        {
          hook: 'useNotchedNoise',
          operation: 'updateBandGains',
          bandGains,
        }
      );
    }
  };

  const updateNotch = (center: number, widthOct: number) => {
    notchFiltersRef.current.forEach((f, i) =>
      applyNotch(f, center, widthOct, i)
    );
  };

  const updateEar = (ear: NotchEar) => {
    if (pannerNodeRef.current && audioContextRef.current) {
      const now = audioContextRef.current.currentTime;
      pannerNodeRef.current.pan.cancelScheduledValues(now);
      pannerNodeRef.current.pan.linearRampToValueAtTime(
        earPan(ear),
        now + 0.02
      );
    }
  };

  const updateVolume = (volume: number) => {
    try {
      if (gainNodeRef.current && audioContextRef.current) {
        const normalizedVolume = volume / 100;
        const now = audioContextRef.current.currentTime;
        gainNodeRef.current.gain.cancelScheduledValues(now);
        gainNodeRef.current.gain.linearRampToValueAtTime(
          normalizedVolume * 0.3,
          now + 0.01
        );
      }
    } catch (error) {
      logError(
        error instanceof Error ? error : new Error('Failed to update volume'),
        {
          hook: 'useNotchedNoise',
          operation: 'updateVolume',
          volume,
        }
      );
    }
  };

  const updateStereoWidth = (width: StereoWidth) => {
    try {
      if (pannerNodeRef.current && audioContextRef.current) {
        const now = audioContextRef.current.currentTime;
        pannerNodeRef.current.pan.cancelScheduledValues(now);
        pannerNodeRef.current.pan.linearRampToValueAtTime(
          getStereoPanValue(width),
          now + 0.01
        );
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to update stereo width'),
        {
          hook: 'useNotchedNoise',
          operation: 'updateStereoWidth',
          width,
        }
      );
    }
  };

  const replaceNoiseSource = (options: NotchedNoiseOptions) => {
    try {
      if (!isPlaying || !audioContextRef.current) return;

      const ctx = audioContextRef.current;
      const oldNode = noiseNodeRef.current;

      const newNode = ctx.createBufferSource();
      newNode.buffer = getNoiseBuffer(options.noiseType);
      newNode.loop = true;

      if (bandFiltersRef.current.length > 0) {
        newNode.connect(bandFiltersRef.current[0]);
        newNode.start();

        noiseNodeRef.current = newNode;

        if (oldNode) {
          try {
            oldNode.stop();
            oldNode.disconnect();
          } catch {
            // Already stopped
          }
        }
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to replace noise source'),
        {
          hook: 'useNotchedNoise',
          operation: 'replaceNoiseSource',
          options,
        }
      );
    }
  };

  return {
    isPlaying,
    play,
    stop,
    toggle: (options: NotchedNoiseOptions) =>
      isPlaying ? stop() : play(options),
    updateBandGains,
    updateVolume,
    updateNotch,
    updateEar,
    updateStereoWidth,
    replaceNoiseSource,
  };
}
