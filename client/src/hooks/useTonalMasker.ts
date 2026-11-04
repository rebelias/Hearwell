import { useRef, useState, useEffect, useCallback } from 'react';
import { logError } from '@/lib/errorLogger';
import { WaveformType } from './useAudioEngine';

// How far ahead of the audio clock CR tones are queued, and how often the queue
// is topped up. Browsers clamp timers to roughly one second in a background
// tab, so the queue has to be deeper than that or the sequence stalls whenever
// the tab is not in front. Keeping it short also means a slider change is heard
// quickly rather than after a long committed run of tones.
const CR_SCHEDULE_AHEAD_SEC = 1.5;
const CR_PUMP_INTERVAL_MS = 200;

/**
 * Where the four CR tones sit.
 *
 * The default set straddles the tinnitus frequency, which is what the published
 * protocol describes. That assumes the listener can hear above their tinnitus
 * pitch. With a sloping high-frequency loss the upper half of the set lands in a
 * region that returns nothing, and half the stimulation is discarded in silence
 * without anything reporting it.
 *
 * Given a ceiling, the whole set is placed underneath it instead: four tones at
 * equal ratio steps, spanning `spreadPercent` downward from just below the
 * ceiling, so every tone falls where hearing still works.
 */
export function generateCRFrequencies(
  baseFreq: number,
  spreadPercent: number,
  ceiling = 0
): number[] {
  let frequencies: number[];

  if (ceiling > 0) {
    const top = ceiling * 0.985; // small margin below the edge
    const bottom = top * Math.max(0.2, 1 - spreadPercent / 100);
    const step = (top / bottom) ** (1 / 3);
    frequencies = [0, 1, 2, 3].map(i => bottom * step ** i);
  } else {
    const spread = (baseFreq * spreadPercent) / 100;
    frequencies = [
      baseFreq - spread * 1.5,
      baseFreq - spread * 0.5,
      baseFreq + spread * 0.5,
      baseFreq + spread * 1.5,
    ];
  }

  return frequencies.map(f => Math.round(Math.max(50, Math.min(20000, f))));
}

export type ModulationType = 'am' | 'fm' | 'both' | 'cr';
export type EarSelection = 'both' | 'left' | 'right';
export type BackgroundSound =
  | 'none'
  | 'white'
  | 'pink'
  | 'cicadas'
  | 'birds'
  | 'ocean'
  | 'rain';

interface TonalMaskerOptions {
  frequency?: number;
  modulationType?: ModulationType;
  modulationRate?: number;
  modulationDepth?: number;
  volume?: number;
  waveform?: WaveformType;
  earSelection?: EarSelection;
  // CR mode specific parameters
  crToneDuration?: number; // Duration of each tone in milliseconds (default: 200ms)
  crGapDuration?: number; // Gap between tones in milliseconds (default: 50ms)
  crFrequencySpread?: number; // Percentage spread around tinnitus frequency (default: 10%)
  crCeiling?: number; // Upper limit for tone placement in Hz. 0 = symmetric around the tinnitus frequency
  crCyclesOn?: number; // Stimulation cycles per block (default: 3, per the published CR protocol)
  crCyclesOff?: number; // Silent cycles after each block (default: 2). 0 = continuous
  crLoudnessBalance?: boolean; // Equalise perceived loudness across the tone set (default: true)
  // Randomized modulation parameters
  randomizeModulation?: boolean; // Enable randomization of modulation parameters
  modulationRateRange?: [number, number]; // Min and max modulation rate for randomization (default: [0.5, 2])
  modulationDepthRange?: [number, number]; // Min and max modulation depth for randomization (default: [30, 70])
  randomizationInterval?: number; // How often to randomize in milliseconds (default: 5000ms)
  // Background sounds
  backgroundSound?: BackgroundSound;
  backgroundVolume?: number; // Background sound volume 0-100 (default: 20)
}

export function useTonalMasker(options: TonalMaskerOptions = {}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const carrierOscRef = useRef<OscillatorNode | null>(null);
  const lfoRef = useRef<OscillatorNode | null>(null);
  const lfoGainAMRef = useRef<GainNode | null>(null);
  const lfoGainFMRef = useRef<GainNode | null>(null);
  const constantSourceRef = useRef<ConstantSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const filterNodeRef = useRef<BiquadFilterNode | null>(null);

  // CR mode specific refs
  const crIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const crToneSequenceRef = useRef<number[]>([]);
  const crCurrentIndexRef = useRef<number>(0);
  // Tones are handed to the audio clock ahead of time, so stopping has to
  // cancel a queue rather than a single "currently playing" node.
  const crScheduledRef = useRef<Set<OscillatorNode>>(new Set());
  const crPlayingRef = useRef<boolean>(false);
  // When each queued tone sounds, on the audio clock. Lets the page show the
  // tone that is audible right now instead of the one most recently queued,
  // which can be up to CR_SCHEDULE_AHEAD_SEC ahead of what the ear hears.
  const crTimelineRef = useRef<{ freq: number; start: number; end: number }[]>(
    []
  );
  // A restart waits a moment between stop and play. If the listener presses
  // stop (or play) inside that gap the pending restart must be cancelled,
  // otherwise it starts the sound again behind their back.
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Randomized modulation refs
  const randomizationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const currentModulationRateRef = useRef<number>(options.modulationRate ?? 1);
  const currentModulationDepthRef = useRef<number>(
    options.modulationDepth ?? 50
  );

  // Background sound refs
  const backgroundNoiseRef = useRef<AudioBufferSourceNode | null>(null);
  const backgroundGainRef = useRef<GainNode | null>(null);
  const backgroundFilterRef = useRef<BiquadFilterNode | null>(null);
  const backgroundBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());

  // Use refs for dynamic updates
  const frequencyRef = useRef<number>(options.frequency ?? 4000);
  const modulationTypeRef = useRef<ModulationType>(
    options.modulationType ?? 'am'
  );
  const modulationRateRef = useRef<number>(options.modulationRate ?? 1);
  const modulationDepthRef = useRef<number>(options.modulationDepth ?? 50);
  const volumeRef = useRef<number>(options.volume ?? 30);
  const waveformRef = useRef<WaveformType>(options.waveform ?? 'sine');
  const earSelectionRef = useRef<EarSelection>(options.earSelection ?? 'both');
  const crToneDurationRef = useRef<number>(options.crToneDuration ?? 200);
  const crGapDurationRef = useRef<number>(options.crGapDuration ?? 50);
  const crFrequencySpreadRef = useRef<number>(options.crFrequencySpread ?? 10);
  const crCeilingRef = useRef<number>(options.crCeiling ?? 0);
  const crCyclesOnRef = useRef<number>(options.crCyclesOn ?? 3);
  const crCyclesOffRef = useRef<number>(options.crCyclesOff ?? 2);
  const crLoudnessBalanceRef = useRef<boolean>(
    options.crLoudnessBalance ?? true
  );
  const randomizeModulationRef = useRef<boolean>(
    options.randomizeModulation ?? false
  );
  const modulationRateRangeRef = useRef<[number, number]>(
    options.modulationRateRange ?? [0.5, 2]
  );
  const modulationDepthRangeRef = useRef<[number, number]>(
    options.modulationDepthRange ?? [30, 70]
  );
  const randomizationIntervalMsRef = useRef<number>(
    options.randomizationInterval ?? 5000
  );
  const backgroundSoundRef = useRef<BackgroundSound>(
    options.backgroundSound ?? 'none'
  );
  const backgroundVolumeRef = useRef<number>(options.backgroundVolume ?? 20);

  // Initialize refs with initial values
  useEffect(() => {
    frequencyRef.current = options.frequency ?? 4000;
    modulationTypeRef.current = options.modulationType ?? 'am';
    modulationRateRef.current = options.modulationRate ?? 1;
    modulationDepthRef.current = options.modulationDepth ?? 50;
    volumeRef.current = options.volume ?? 30;
    waveformRef.current = options.waveform ?? 'sine';
    earSelectionRef.current = options.earSelection ?? 'both';
    crToneDurationRef.current = options.crToneDuration ?? 200;
    crGapDurationRef.current = options.crGapDuration ?? 50;
    crFrequencySpreadRef.current = options.crFrequencySpread ?? 10;
    crCeilingRef.current = options.crCeiling ?? 0;
    crCyclesOnRef.current = options.crCyclesOn ?? 3;
    crCyclesOffRef.current = options.crCyclesOff ?? 2;
    crLoudnessBalanceRef.current = options.crLoudnessBalance ?? true;
    randomizeModulationRef.current = options.randomizeModulation ?? false;
    modulationRateRangeRef.current = options.modulationRateRange ?? [0.5, 2];
    modulationDepthRangeRef.current = options.modulationDepthRange ?? [30, 70];
    randomizationIntervalMsRef.current = options.randomizationInterval ?? 5000;
    backgroundSoundRef.current = options.backgroundSound ?? 'none';
    backgroundVolumeRef.current = options.backgroundVolume ?? 20;

    // Initialize current modulation values
    currentModulationRateRef.current = options.modulationRate ?? 1;
    currentModulationDepthRef.current = options.modulationDepth ?? 50;
  }, [
    options.frequency,
    options.modulationType,
    options.modulationRate,
    options.modulationDepth,
    options.volume,
    options.waveform,
    options.earSelection,
    options.crToneDuration,
    options.crGapDuration,
    options.crFrequencySpread,
    options.crCeiling,
    options.crCyclesOn,
    options.crCyclesOff,
    options.crLoudnessBalance,
    options.randomizeModulation,
    options.modulationRateRange,
    options.modulationDepthRange,
    options.randomizationInterval,
    options.backgroundSound,
    options.backgroundVolume,
  ]);

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      // Stop randomization interval
      if (randomizationIntervalRef.current) {
        clearInterval(randomizationIntervalRef.current);
        randomizationIntervalRef.current = null;
      }

      // Stop CR interval
      if (crIntervalRef.current) {
        clearInterval(crIntervalRef.current);
        crIntervalRef.current = null;
      }

      // Stop oscillators
      if (carrierOscRef.current) {
        try {
          carrierOscRef.current.stop();
        } catch {
          // Already stopped
        }
        carrierOscRef.current.disconnect();
        carrierOscRef.current = null;
      }

      // Cancel any CR tones already queued on the audio clock
      crScheduledRef.current.forEach(oscillator => {
        try {
          oscillator.onended = null;
          oscillator.stop();
        } catch {
          // Already stopped
        }
        oscillator.disconnect();
      });
      crScheduledRef.current.clear();
      crTimelineRef.current = [];

      if (lfoRef.current) {
        try {
          lfoRef.current.stop();
        } catch {
          // Already stopped
        }
        lfoRef.current.disconnect();
        lfoRef.current = null;
      }

      if (constantSourceRef.current) {
        try {
          constantSourceRef.current.stop();
        } catch {
          // Already stopped
        }
        constantSourceRef.current.disconnect();
        constantSourceRef.current = null;
      }

      // Stop background sound
      if (backgroundNoiseRef.current) {
        try {
          backgroundNoiseRef.current.stop();
        } catch {
          // Already stopped
        }
        backgroundNoiseRef.current.disconnect();
        backgroundNoiseRef.current = null;
      }

      // Disconnect nodes
      if (gainNodeRef.current) {
        gainNodeRef.current.disconnect();
        gainNodeRef.current = null;
      }

      if (pannerRef.current) {
        pannerRef.current.disconnect();
        pannerRef.current = null;
      }

      if (filterNodeRef.current) {
        filterNodeRef.current.disconnect();
        filterNodeRef.current = null;
      }

      if (lfoGainAMRef.current) {
        lfoGainAMRef.current.disconnect();
        lfoGainAMRef.current = null;
      }

      if (lfoGainFMRef.current) {
        lfoGainFMRef.current.disconnect();
        lfoGainFMRef.current = null;
      }

      if (backgroundGainRef.current) {
        backgroundGainRef.current.disconnect();
        backgroundGainRef.current = null;
      }

      if (backgroundFilterRef.current) {
        backgroundFilterRef.current.disconnect();
        backgroundFilterRef.current = null;
      }

      // Close audio context
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []); // Empty deps - only run on mount/unmount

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
          hook: 'useTonalMasker',
          operation: 'initAudioContext',
        }
      );
      throw error;
    }
  };

  const resumeAudioContext = async () => {
    try {
      const ctx = initAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to resume AudioContext'),
        {
          hook: 'useTonalMasker',
          operation: 'resumeAudioContext',
        }
      );
      throw error;
    }
  };

  // Shuffle array using Fisher-Yates algorithm
  const shuffleArray = <T>(array: T[]): T[] => {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  };

  // A-weighting curve (IEC 61672), used inverted to balance the CR tone set.
  // The ear is not equally sensitive across the spread, so identical gain makes
  // the highest tone audibly quieter than the lowest — which defeats the point
  // of stimulating the four frequency regions comparably.
  const aWeightingDb = (f: number): number => {
    const f2 = f * f;
    const ra =
      (12194 ** 2 * f2 * f2) /
      ((f2 + 20.6 ** 2) *
        Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) *
        (f2 + 12194 ** 2));
    return 20 * Math.log10(ra) + 2.0;
  };

  // Multiplier that makes `freq` sound about as loud as `refFreq`.
  // Clamped so balancing can never run away from the user's volume setting.
  const loudnessBalancedGain = (freq: number, refFreq: number): number => {
    if (!crLoudnessBalanceRef.current) {
      return 1;
    }
    const deltaDb = aWeightingDb(refFreq) - aWeightingDb(freq);
    return Math.max(0.5, Math.min(2, 10 ** (deltaDb / 20)));
  };

  // Play a single CR tone
  // Place one CR tone on the audio clock at an exact time.
  //
  // Two things matter here. The tone starts at `startTime` rather than whenever
  // a timer happens to fire, and its level is ramped in and out instead of
  // switching on at full amplitude. Starting or stopping a wave instantly is a
  // step change in the signal, and a step is heard as a click. That click is
  // broadband, so it carries even at frequencies the listener cannot otherwise
  // hear, and it is most obvious when a single ear is selected.
  const scheduleCRTone = (
    ctx: AudioContext,
    frequency: number,
    startTime: number,
    durationSec: number
  ) => {
    const oscillator = ctx.createOscillator();
    const waveformType =
      waveformRef.current === 'filtered' ? 'sine' : waveformRef.current;
    oscillator.type = waveformType as OscillatorType;
    oscillator.frequency.value = frequency;

    // Balanced so every tone in the set lands at a comparable loudness rather
    // than a comparable signal level
    const peak = Math.min(
      1,
      (volumeRef.current / 100) *
        loudnessBalancedGain(frequency, frequencyRef.current)
    );

    // Long enough to remove the click, short enough to keep the tone's edges
    // crisp; never more than a quarter of the tone itself.
    const fade = Math.min(0.008, durationSec / 4);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + fade);
    gain.gain.setValueAtTime(peak, startTime + durationSec - fade);
    gain.gain.linearRampToValueAtTime(0, startTime + durationSec);

    const panner = ctx.createStereoPanner();
    if (earSelectionRef.current === 'left') {
      panner.pan.value = -1;
    } else if (earSelectionRef.current === 'right') {
      panner.pan.value = 1;
    } else {
      panner.pan.value = 0;
    }

    let filter: BiquadFilterNode | null = null;
    if (waveformRef.current === 'filtered') {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1000;
      filter.Q.value = 1;
      oscillator.connect(filter);
      filter.connect(gain);
    } else {
      oscillator.connect(gain);
    }

    gain.connect(panner);
    panner.connect(ctx.destination);

    oscillator.start(startTime);
    oscillator.stop(startTime + durationSec + 0.01);

    crScheduledRef.current.add(oscillator);
    crTimelineRef.current.push({
      freq: frequency,
      start: startTime,
      end: startTime + durationSec,
    });
    oscillator.onended = () => {
      crScheduledRef.current.delete(oscillator);
      oscillator.disconnect();
      filter?.disconnect();
      gain.disconnect();
      panner.disconnect();
    };
  };

  // Load audio file and cache it
  const loadAudioFile = async (filename: string): Promise<AudioBuffer> => {
    const cache = backgroundBufferCacheRef.current;

    // Check cache first
    const cachedBuffer = cache.get(filename);
    if (cachedBuffer) {
      return cachedBuffer;
    }

    try {
      const ctx = initAudioContext();
      const response = await fetch(`/sounds/${filename}`);
      if (!response.ok) {
        throw new Error(`Failed to load audio file: ${filename}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

      // Cache the buffer
      cache.set(filename, audioBuffer);
      return audioBuffer;
    } catch (error) {
      logError(
        error instanceof Error ? error : new Error('Failed to load audio file'),
        {
          hook: 'useTonalMasker',
          operation: 'loadAudioFile',
          filename,
        }
      );
      throw error;
    }
  };

  // Broadband noise for the white/pink background options. Generated rather
  // than fetched so that pairing CR with white or pink noise — the combination
  // people most often reach for — works in one place, offline, with no second
  // tool open in another tab.
  const createNoiseBuffer = (type: 'white' | 'pink'): AudioBuffer => {
    const ctx = initAudioContext();
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);

      if (type === 'pink') {
        // Paul Kellet's pink noise approximation (as used in useNoiseGenerator)
        let b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0,
          b4 = 0,
          b5 = 0,
          b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
        }
      } else {
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
    }

    return buffer;
  };

  // Create background sound buffer procedurally (fallback if files not available)
  const createBackgroundSoundBuffer = (
    type: 'cicadas' | 'birds' | 'ocean' | 'rain',
    duration: number = 10
  ): AudioBuffer => {
    const ctx = initAudioContext();
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * duration;
    const buffer = ctx.createBuffer(2, length, sampleRate);

    const leftChannel = buffer.getChannelData(0);
    const rightChannel = buffer.getChannelData(1);

    switch (type) {
      case 'cicadas': {
        // Realistic cicada chirping: rapid bursts of high-frequency tones
        let chirpPhase = 0;
        let chirpActive = false;
        let chirpDuration = 0;
        let chirpFrequency = 4000;
        let chirpCountdown = 0;

        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;

          // Chirp timing: active for ~50ms, then pause for 100-300ms
          if (chirpCountdown <= 0) {
            if (chirpActive) {
              // End chirp, start pause
              chirpActive = false;
              chirpCountdown = sampleRate * (0.1 + Math.random() * 0.2); // 100-300ms pause
              chirpPhase = 0;
            } else {
              // Start new chirp
              chirpActive = true;
              chirpDuration = sampleRate * (0.03 + Math.random() * 0.02); // 30-50ms chirp
              chirpCountdown = chirpDuration;
              chirpFrequency = 3500 + Math.random() * 3000; // 3.5-6.5 kHz
            }
          }

          let sample = 0;
          if (chirpActive) {
            // Rapid frequency modulation for chirp effect
            const modFreq = chirpFrequency + Math.sin(chirpPhase * 20) * 500;
            sample = Math.sin(2 * Math.PI * modFreq * t);
            // Envelope: quick attack, sustain, quick release
            const envelope = Math.min(
              1,
              Math.min(
                chirpPhase / (sampleRate * 0.005),
                (chirpDuration - chirpPhase) / (sampleRate * 0.005)
              )
            );
            sample *= envelope * 0.4;
            chirpPhase++;
          }

          // Add some background noise/hum
          sample += (Math.random() * 2 - 1) * 0.05;

          leftChannel[i] = sample;
          rightChannel[i] = sample * (0.8 + Math.random() * 0.4); // Slight stereo variation
          chirpCountdown--;
        }
        break;
      }

      case 'birds': {
        // Realistic bird calls: distinct melodic patterns with pauses
        let birdCallPhase = 0;
        let birdCallActive = false;
        let birdCallDuration = 0;
        let birdCallFrequency = 2000;
        let birdCallCountdown = 0;
        let birdCallPattern = 0;

        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;

          // Bird call timing: calls last 200-800ms, pauses 500-2000ms
          if (birdCallCountdown <= 0) {
            if (birdCallActive) {
              // End call, start pause
              birdCallActive = false;
              birdCallCountdown = sampleRate * (0.5 + Math.random() * 1.5); // 500-2000ms pause
              birdCallPhase = 0;
              birdCallPattern = Math.floor(Math.random() * 3); // Different call patterns
            } else {
              // Start new call
              birdCallActive = true;
              birdCallDuration = sampleRate * (0.2 + Math.random() * 0.6); // 200-800ms call
              birdCallCountdown = birdCallDuration;
              birdCallFrequency = 1500 + Math.random() * 2500; // 1.5-4 kHz
              birdCallPhase = 0;
            }
          }

          let sample = 0;
          if (birdCallActive) {
            // Create melodic pattern with frequency sweeps
            let freq = birdCallFrequency;
            const progress = birdCallPhase / birdCallDuration;

            if (birdCallPattern === 0) {
              // Rising trill
              freq += progress * 1000;
            } else if (birdCallPattern === 1) {
              // Falling then rising
              freq += Math.sin(progress * Math.PI * 2) * 800;
            } else {
              // Wobble
              freq += Math.sin(progress * Math.PI * 8) * 400;
            }

            sample = Math.sin(2 * Math.PI * freq * t);
            // Envelope: smooth attack and release
            const envelope = Math.sin(progress * Math.PI) * 0.5;
            sample *= envelope;
            birdCallPhase++;
          }

          // Add subtle background
          sample += (Math.random() * 2 - 1) * 0.03;

          leftChannel[i] = sample;
          rightChannel[i] = sample * (0.9 + Math.random() * 0.2);
          birdCallCountdown--;
        }
        break;
      }

      case 'ocean':
        // Realistic ocean waves: low-frequency rumbling with white noise overlay
        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;

          // Low-frequency wave component (20-200 Hz) - the rumble
          const waveFreq1 = 30 + Math.sin(t * 0.05) * 20;
          const waveFreq2 = 80 + Math.sin(t * 0.07) * 50;
          const wave1 = Math.sin(2 * Math.PI * waveFreq1 * t) * 0.6;
          const wave2 = Math.sin(2 * Math.PI * waveFreq2 * t) * 0.4;

          // Wave envelope - slow rise and fall
          const waveEnvelope = 0.5 + 0.5 * Math.sin(t * 0.3);

          // White noise for water movement (filtered to mid frequencies)
          const noise = Math.random() * 2 - 1;
          // Filter noise: emphasize 200-2000 Hz range
          const noiseFilter = 0.3 + 0.2 * Math.sin(2 * Math.PI * 500 * t);
          const filteredNoise = noise * noiseFilter * 0.3;

          // Combine: waves + noise
          const combined = (wave1 + wave2) * waveEnvelope + filteredNoise;

          // Stereo panning for realism
          const pan = Math.sin(t * 0.1) * 0.3; // Slow panning
          leftChannel[i] = combined * (0.7 + pan);
          rightChannel[i] = combined * (0.7 - pan);
        }
        break;

      case 'rain':
        // Realistic rain: filtered white noise with occasional drops
        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;

          // Base white noise
          const noise = Math.random() * 2 - 1;

          // Filter: emphasize high frequencies (2-8 kHz) like rain hitting surfaces
          const filterGain = 0.4 + 0.3 * Math.sin(2 * Math.PI * 3000 * t);
          let filtered = noise * filterGain;

          // Add occasional "drops" - brief spikes
          if (Math.random() < 0.01) {
            // 1% chance per sample
            const dropFreq = 4000 + Math.random() * 2000;
            const drop = Math.sin(2 * Math.PI * dropFreq * t) * 0.2;
            filtered += drop;
          }

          // Envelope variation
          const envelope = 0.7 + 0.3 * Math.random();
          filtered *= envelope * 0.4;

          leftChannel[i] = filtered;
          rightChannel[i] = filtered * (0.85 + Math.random() * 0.3);
        }
        break;
    }

    return buffer;
  };

  // Start background sound
  const startBackgroundSound = async () => {
    if (backgroundSoundRef.current === 'none') {
      return;
    }

    try {
      const ctx = initAudioContext();

      // Stop existing background sound
      stopBackgroundSound();

      // Map sound types to filenames (MP3 format)
      const soundFiles: Record<string, string> = {
        cicadas: 'cicadas.mp3',
        birds: 'birds.mp3',
        ocean: 'ocean.mp3',
        rain: 'rain.mp3',
      };

      let buffer: AudioBuffer;
      const selected = backgroundSoundRef.current;

      if (selected === 'white' || selected === 'pink') {
        // Broadband noise is synthesised, never fetched
        buffer = createNoiseBuffer(selected);
      } else {
        const filename = soundFiles[selected];

        // Try to load the audio file
        try {
          buffer = await loadAudioFile(filename);
        } catch {
          // Fallback to procedural generation if file not found
          console.warn(
            `Audio file not found: ${filename}, using procedural generation`
          );
          buffer = createBackgroundSoundBuffer(selected, 10);
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      // Create gain node for volume control
      const gain = ctx.createGain();
      gain.gain.value = backgroundVolumeRef.current / 100;

      // Connect: source -> gain -> destination (no filter for real sounds)
      source.connect(gain);
      gain.connect(ctx.destination);

      source.start();

      backgroundNoiseRef.current = source;
      backgroundGainRef.current = gain;
      backgroundFilterRef.current = null; // No filter for real sounds
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to start background sound'),
        {
          hook: 'useTonalMasker',
          operation: 'startBackgroundSound',
          soundType: backgroundSoundRef.current,
        }
      );
    }
  };

  // Stop background sound
  const stopBackgroundSound = () => {
    if (backgroundNoiseRef.current) {
      try {
        backgroundNoiseRef.current.stop();
      } catch {
        // Already stopped
      }
      backgroundNoiseRef.current.disconnect();
      backgroundNoiseRef.current = null;
    }
    if (backgroundGainRef.current) {
      backgroundGainRef.current.disconnect();
      backgroundGainRef.current = null;
    }
    if (backgroundFilterRef.current) {
      backgroundFilterRef.current.disconnect();
      backgroundFilterRef.current = null;
    }
  };

  // Randomize modulation parameters
  const randomizeModulation = () => {
    if (
      !randomizeModulationRef.current ||
      modulationTypeRef.current === 'cr' ||
      !isPlaying ||
      !audioContextRef.current
    ) {
      return;
    }

    const [minRate, maxRate] = modulationRateRangeRef.current;
    const [minDepth, maxDepth] = modulationDepthRangeRef.current;

    // Generate random values within range
    currentModulationRateRef.current =
      minRate + Math.random() * (maxRate - minRate);
    currentModulationDepthRef.current =
      minDepth + Math.random() * (maxDepth - minDepth);

    const ctx = audioContextRef.current;
    const currentTime = ctx.currentTime;

    // Update LFO frequency smoothly if playing
    if (lfoRef.current) {
      lfoRef.current.frequency.cancelScheduledValues(currentTime);
      lfoRef.current.frequency.setValueAtTime(
        lfoRef.current.frequency.value,
        currentTime
      );
      lfoRef.current.frequency.linearRampToValueAtTime(
        currentModulationRateRef.current,
        currentTime + 0.05 // 50ms ramp for randomization
      );
    }

    // Update AM gain smoothly if playing
    if (
      lfoGainAMRef.current &&
      constantSourceRef.current &&
      (modulationTypeRef.current === 'am' ||
        modulationTypeRef.current === 'both')
    ) {
      const depth = currentModulationDepthRef.current / 100;

      lfoGainAMRef.current.gain.cancelScheduledValues(currentTime);
      lfoGainAMRef.current.gain.setValueAtTime(
        lfoGainAMRef.current.gain.value,
        currentTime
      );
      lfoGainAMRef.current.gain.linearRampToValueAtTime(
        depth / 2,
        currentTime + 0.05
      );

      constantSourceRef.current.offset.cancelScheduledValues(currentTime);
      constantSourceRef.current.offset.setValueAtTime(
        constantSourceRef.current.offset.value,
        currentTime
      );
      constantSourceRef.current.offset.linearRampToValueAtTime(
        1 - depth / 2,
        currentTime + 0.05
      );
    }

    // Update FM gain smoothly if playing
    if (
      lfoGainFMRef.current &&
      (modulationTypeRef.current === 'fm' ||
        modulationTypeRef.current === 'both')
    ) {
      const depth = currentModulationDepthRef.current / 100;

      lfoGainFMRef.current.gain.cancelScheduledValues(currentTime);
      lfoGainFMRef.current.gain.setValueAtTime(
        lfoGainFMRef.current.gain.value,
        currentTime
      );
      lfoGainFMRef.current.gain.linearRampToValueAtTime(
        frequencyRef.current * depth,
        currentTime + 0.05
      );
    }
  };

  // Start randomization interval
  const startRandomization = () => {
    if (!randomizeModulationRef.current || modulationTypeRef.current === 'cr') {
      return;
    }

    // Randomize immediately
    randomizeModulation();

    // Set up interval for periodic randomization
    if (randomizationIntervalRef.current) {
      clearInterval(randomizationIntervalRef.current);
    }
    randomizationIntervalRef.current = setInterval(() => {
      if (isPlaying && randomizeModulationRef.current) {
        randomizeModulation();
      }
    }, randomizationIntervalMsRef.current);
  };

  // Stop randomization interval
  const stopRandomization = () => {
    if (randomizationIntervalRef.current) {
      clearInterval(randomizationIntervalRef.current);
      randomizationIntervalRef.current = null;
    }
  };

  // CR mode: Play randomized sequence of tones
  const playCRSequence = async () => {
    try {
      const ctx = initAudioContext();

      if (ctx.state === 'suspended') {
        await resumeAudioContext();
      }

      // Generate the 4 frequencies
      const frequencies = generateCRFrequencies(
        frequencyRef.current,
        crFrequencySpreadRef.current,
        crCeilingRef.current
      );

      // Create randomized sequence
      crToneSequenceRef.current = shuffleArray(frequencies);
      crCurrentIndexRef.current = 0;

      // One cycle is a full pass through the shuffled tone set. The published CR
      // protocol is intermittent rather than continuous: a block of stimulation
      // cycles is followed by silent cycles, which is what lets the
      // desynchronised state settle instead of re-entraining to the stimulus.
      let cyclesSinceRest = 0;

      // Where the next tone belongs on the audio clock. Each tone's position is
      // derived from this running total rather than from when a timer fired, so
      // spacing stays exact and errors cannot accumulate.
      let nextToneTime = ctx.currentTime + 0.05;

      const pump = () => {
        if (!crPlayingRef.current || modulationTypeRef.current !== 'cr') {
          return;
        }

        // If the tab was suspended long enough for the queue to fall behind the
        // audio clock, resume from now. Scheduling the backlog instead would
        // hand the output a burst of tones whose start times have all passed,
        // and Web Audio plays those immediately, one on top of another.
        if (nextToneTime < ctx.currentTime) {
          nextToneTime = ctx.currentTime + 0.05;
        }

        while (nextToneTime < ctx.currentTime + CR_SCHEDULE_AHEAD_SEC) {
          const toneSec = crToneDurationRef.current / 1000;
          const gapSec = crGapDurationRef.current / 1000;

          scheduleCRTone(
            ctx,
            crToneSequenceRef.current[crCurrentIndexRef.current],
            nextToneTime,
            toneSec
          );
          nextToneTime += toneSec + gapSec;

          crCurrentIndexRef.current++;
          if (crCurrentIndexRef.current >= crToneSequenceRef.current.length) {
            // Reshuffle for next cycle
            crToneSequenceRef.current = shuffleArray(frequencies);
            crCurrentIndexRef.current = 0;
            cyclesSinceRest++;

            // Rest block: leave a silent gap the length of crCyclesOff cycles
            const cyclesOff = crCyclesOffRef.current;
            if (cyclesOff > 0 && cyclesSinceRest >= crCyclesOnRef.current) {
              cyclesSinceRest = 0;
              nextToneTime +=
                crToneSequenceRef.current.length *
                (toneSec + gapSec) *
                cyclesOff;
            }
          }
        }
      };

      // Start playing. The timer only tops the queue up; it never decides when a
      // tone sounds, so clamping it in a background tab cannot distort the
      // protocol.
      crPlayingRef.current = true;
      pump();
      crIntervalRef.current = setInterval(pump, CR_PUMP_INTERVAL_MS);
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to play CR sequence'),
        {
          hook: 'useTonalMasker',
          operation: 'playCRSequence',
        }
      );
      setIsPlaying(false);
      throw error;
    }
  };

  const play = async () => {
    try {
      const ctx = initAudioContext();

      // Resume AudioContext if suspended
      if (ctx.state === 'suspended') {
        await resumeAudioContext();
      }

      // Clean up existing nodes
      stop();

      // CR mode uses different playback mechanism
      if (modulationTypeRef.current === 'cr') {
        // Start background sound for CR mode too (async but don't await)
        startBackgroundSound().catch(() => {
          // Error already logged
        });
        setIsPlaying(true);
        playCRSequence();
        return;
      }

      // Create carrier oscillator
      const carrier = ctx.createOscillator();
      const waveformType =
        waveformRef.current === 'filtered' ? 'sine' : waveformRef.current;
      carrier.type = waveformType as OscillatorType;
      carrier.frequency.value = frequencyRef.current;

      // Create main gain node
      const mainGain = ctx.createGain();
      mainGain.gain.value = volumeRef.current / 100;

      // Create stereo panner
      const panner = ctx.createStereoPanner();
      if (earSelectionRef.current === 'left') {
        panner.pan.value = -1;
      } else if (earSelectionRef.current === 'right') {
        panner.pan.value = 1;
      } else {
        panner.pan.value = 0;
      }

      // Start background sound (async but don't await - non-blocking)
      startBackgroundSound().catch(() => {
        // Error already logged in startBackgroundSound
      });

      // Start randomization if enabled
      startRandomization();

      // Use randomized values if randomization is enabled, otherwise use base values
      const effectiveModulationRate = randomizeModulationRef.current
        ? currentModulationRateRef.current
        : modulationRateRef.current;
      const effectiveModulationDepth = randomizeModulationRef.current
        ? currentModulationDepthRef.current
        : modulationDepthRef.current;

      // Create LFO for modulation
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = effectiveModulationRate;

      // Apply modulation based on type
      if (
        modulationTypeRef.current === 'am' ||
        modulationTypeRef.current === 'both'
      ) {
        // Amplitude Modulation: LFO modulates the gain
        const depth = effectiveModulationDepth / 100; // 0-1
        const baseGain = 1 - depth; // Minimum gain level

        // Create a gain node that will be modulated
        const amGain = ctx.createGain();
        amGain.gain.value = baseGain; // Set base gain

        // Create a gain node to scale the LFO output
        // LFO outputs -1 to 1, we want to scale it to modulate gain from baseGain to 1
        const lfoGainAM = ctx.createGain();
        lfoGainAM.gain.value = depth / 2; // Scale LFO to half depth

        // Create a constant source for DC offset
        const constantSource = ctx.createConstantSource();
        constantSource.offset.value = 1 - depth / 2; // Center point: (1 - depth/2) + (±depth/2) = 1-depth to 1

        // Connect LFO through gain to the amGain.gain AudioParam
        lfo.connect(lfoGainAM);
        lfoGainAM.connect(amGain.gain);

        // Connect constant source to add DC offset
        // Note: AudioParam can accept multiple connections, they will be summed
        constantSource.connect(amGain.gain);
        constantSource.start();

        carrier.connect(amGain);
        amGain.connect(mainGain);

        lfoGainAMRef.current = lfoGainAM;
        constantSourceRef.current = constantSource;
      } else {
        // No AM, connect carrier directly
        carrier.connect(mainGain);
      }

      if (
        modulationTypeRef.current === 'fm' ||
        modulationTypeRef.current === 'both'
      ) {
        // Frequency Modulation: LFO modulates the carrier frequency
        const lfoGainFM = ctx.createGain();
        const depth = effectiveModulationDepth / 100;
        // FM depth: modulate frequency by ±(depth * frequency)
        lfoGainFM.gain.value = frequencyRef.current * depth;

        lfo.connect(lfoGainFM);
        lfoGainFM.connect(carrier.frequency);

        lfoGainFMRef.current = lfoGainFM;
      }

      // Apply low-pass filter for 'filtered' waveform
      if (waveformRef.current === 'filtered') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1000; // 1kHz cutoff
        filter.Q.value = 1;

        mainGain.connect(filter);
        filter.connect(panner);
        filterNodeRef.current = filter;
      } else {
        mainGain.connect(panner);
      }

      panner.connect(ctx.destination);

      // Start oscillators
      lfo.start();
      carrier.start();

      // Store references
      carrierOscRef.current = carrier;
      lfoRef.current = lfo;
      gainNodeRef.current = mainGain;
      pannerRef.current = panner;

      setIsPlaying(true);
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to play modulated tone'),
        {
          hook: 'useTonalMasker',
          operation: 'play',
          frequency: frequencyRef.current,
          modulationType: modulationTypeRef.current,
        }
      );
      setIsPlaying(false);
      throw error;
    }
  };

  const stop = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    // Stop randomization
    stopRandomization();

    // Stop background sound
    stopBackgroundSound();

    // Stop CR mode
    crPlayingRef.current = false;

    if (crIntervalRef.current) {
      clearInterval(crIntervalRef.current);
      crIntervalRef.current = null;
    }

    // Tones are queued ahead of the audio clock, so stopping means cancelling
    // what has already been handed over, not just breaking out of a loop.
    crScheduledRef.current.forEach(oscillator => {
      try {
        oscillator.onended = null;
        oscillator.stop();
      } catch {
        // Already stopped
      }
      oscillator.disconnect();
    });
    crScheduledRef.current.clear();
    crTimelineRef.current = [];

    // Stop continuous modulation modes
    if (carrierOscRef.current) {
      try {
        carrierOscRef.current.stop();
      } catch {
        // Already stopped
      }
      carrierOscRef.current.disconnect();
      carrierOscRef.current = null;
    }

    if (lfoRef.current) {
      try {
        lfoRef.current.stop();
      } catch {
        // Already stopped
      }
      lfoRef.current.disconnect();
      lfoRef.current = null;
    }

    if (lfoGainAMRef.current) {
      lfoGainAMRef.current.disconnect();
      lfoGainAMRef.current = null;
    }

    if (constantSourceRef.current) {
      try {
        constantSourceRef.current.stop();
      } catch {
        // Already stopped
      }
      constantSourceRef.current.disconnect();
      constantSourceRef.current = null;
    }

    if (lfoGainFMRef.current) {
      lfoGainFMRef.current.disconnect();
      lfoGainFMRef.current = null;
    }

    if (gainNodeRef.current) {
      gainNodeRef.current.disconnect();
      gainNodeRef.current = null;
    }

    if (pannerRef.current) {
      pannerRef.current.disconnect();
      pannerRef.current = null;
    }

    if (filterNodeRef.current) {
      filterNodeRef.current.disconnect();
      filterNodeRef.current = null;
    }

    setIsPlaying(false);
  }, [stopRandomization, stopBackgroundSound]);

  const updateFrequency = (newFrequency: number) => {
    try {
      frequencyRef.current = newFrequency;

      // For CR mode or if not playing, just update the ref
      if (
        modulationTypeRef.current === 'cr' ||
        !isPlaying ||
        !audioContextRef.current
      ) {
        return;
      }

      const ctx = audioContextRef.current;
      const currentTime = ctx.currentTime;

      // Update carrier frequency smoothly
      if (carrierOscRef.current) {
        carrierOscRef.current.frequency.cancelScheduledValues(currentTime);
        carrierOscRef.current.frequency.setValueAtTime(
          carrierOscRef.current.frequency.value,
          currentTime
        );
        carrierOscRef.current.frequency.linearRampToValueAtTime(
          newFrequency,
          currentTime + 0.01 // 10ms ramp for smooth transition
        );
      }

      // Update FM gain if FM is active
      if (
        lfoGainFMRef.current &&
        (modulationTypeRef.current === 'fm' ||
          modulationTypeRef.current === 'both')
      ) {
        const depth = randomizeModulationRef.current
          ? currentModulationDepthRef.current / 100
          : modulationDepthRef.current / 100;
        lfoGainFMRef.current.gain.cancelScheduledValues(currentTime);
        lfoGainFMRef.current.gain.setValueAtTime(
          lfoGainFMRef.current.gain.value,
          currentTime
        );
        lfoGainFMRef.current.gain.linearRampToValueAtTime(
          newFrequency * depth,
          currentTime + 0.01
        );
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to update frequency'),
        {
          hook: 'useTonalMasker',
          operation: 'updateFrequency',
        }
      );
    }
  };

  /** Stop and start again with the current settings. Cancellable by stop(). */
  const scheduleRestart = () => {
    stop();
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      play();
    }, 50);
  };

  /**
   * CR settings that change the tone set (spread, ceiling) only need the
   * queue rebuilt. Doing it in place keeps the player "playing" throughout,
   * so there is no gap in which a press on stop could be lost.
   */
  const restartCR = () => {
    if (!crPlayingRef.current) return;
    if (crIntervalRef.current) {
      clearInterval(crIntervalRef.current);
      crIntervalRef.current = null;
    }
    crScheduledRef.current.forEach(oscillator => {
      try {
        oscillator.onended = null;
        oscillator.stop();
      } catch {
        // Already stopped
      }
      oscillator.disconnect();
    });
    crScheduledRef.current.clear();
    crTimelineRef.current = [];
    crPlayingRef.current = false;
    playCRSequence();
  };

  const updateModulationType = async (newType: ModulationType) => {
    modulationTypeRef.current = newType;
    if (isPlaying) scheduleRestart();
  };

  const updateModulationRate = (newRate: number) => {
    try {
      modulationRateRef.current = newRate;

      // Don't update if randomization is active (it manages its own rate)
      if (randomizeModulationRef.current && isPlaying) {
        return;
      }

      if (lfoRef.current && isPlaying && audioContextRef.current) {
        const ctx = audioContextRef.current;
        const currentTime = ctx.currentTime;

        // Smooth transition
        lfoRef.current.frequency.cancelScheduledValues(currentTime);
        lfoRef.current.frequency.setValueAtTime(
          lfoRef.current.frequency.value,
          currentTime
        );
        lfoRef.current.frequency.linearRampToValueAtTime(
          newRate,
          currentTime + 0.01
        );
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to update modulation rate'),
        {
          hook: 'useTonalMasker',
          operation: 'updateModulationRate',
        }
      );
    }
  };

  const updateModulationDepth = (newDepth: number) => {
    try {
      modulationDepthRef.current = newDepth;

      // Don't update if randomization is active (it manages its own depth)
      if (randomizeModulationRef.current && isPlaying) {
        return;
      }

      const depth = newDepth / 100;

      if (isPlaying && audioContextRef.current) {
        const ctx = audioContextRef.current;
        const currentTime = ctx.currentTime;

        // Update AM if active - smooth transition
        if (
          lfoGainAMRef.current &&
          constantSourceRef.current &&
          (modulationTypeRef.current === 'am' ||
            modulationTypeRef.current === 'both')
        ) {
          lfoGainAMRef.current.gain.cancelScheduledValues(currentTime);
          lfoGainAMRef.current.gain.setValueAtTime(
            lfoGainAMRef.current.gain.value,
            currentTime
          );
          lfoGainAMRef.current.gain.linearRampToValueAtTime(
            depth / 2,
            currentTime + 0.01
          );

          constantSourceRef.current.offset.cancelScheduledValues(currentTime);
          constantSourceRef.current.offset.setValueAtTime(
            constantSourceRef.current.offset.value,
            currentTime
          );
          constantSourceRef.current.offset.linearRampToValueAtTime(
            1 - depth / 2,
            currentTime + 0.01
          );
        }

        // Update FM if active - smooth transition
        if (
          lfoGainFMRef.current &&
          (modulationTypeRef.current === 'fm' ||
            modulationTypeRef.current === 'both')
        ) {
          lfoGainFMRef.current.gain.cancelScheduledValues(currentTime);
          lfoGainFMRef.current.gain.setValueAtTime(
            lfoGainFMRef.current.gain.value,
            currentTime
          );
          lfoGainFMRef.current.gain.linearRampToValueAtTime(
            frequencyRef.current * depth,
            currentTime + 0.01
          );
        }
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to update modulation depth'),
        {
          hook: 'useTonalMasker',
          operation: 'updateModulationDepth',
        }
      );
    }
  };

  const updateVolume = (newVolume: number) => {
    try {
      volumeRef.current = newVolume;
      if (gainNodeRef.current && audioContextRef.current) {
        const ctx = audioContextRef.current;
        const currentTime = ctx.currentTime;

        // Smooth volume transition
        gainNodeRef.current.gain.cancelScheduledValues(currentTime);
        gainNodeRef.current.gain.setValueAtTime(
          gainNodeRef.current.gain.value,
          currentTime
        );
        gainNodeRef.current.gain.linearRampToValueAtTime(
          newVolume / 100,
          currentTime + 0.01
        );
      }
    } catch (error) {
      logError(
        error instanceof Error ? error : new Error('Failed to update volume'),
        {
          hook: 'useTonalMasker',
          operation: 'updateVolume',
        }
      );
    }
  };

  const updateWaveform = (newWaveform: WaveformType) => {
    waveformRef.current = newWaveform;
    if (isPlaying) scheduleRestart();
  };

  const updateEarSelection = (newEar: EarSelection) => {
    try {
      earSelectionRef.current = newEar;
      if (pannerRef.current && audioContextRef.current) {
        if (newEar === 'left') {
          pannerRef.current.pan.setValueAtTime(
            -1,
            audioContextRef.current.currentTime
          );
        } else if (newEar === 'right') {
          pannerRef.current.pan.setValueAtTime(
            1,
            audioContextRef.current.currentTime
          );
        } else {
          pannerRef.current.pan.setValueAtTime(
            0,
            audioContextRef.current.currentTime
          );
        }
      }
    } catch (error) {
      logError(
        error instanceof Error
          ? error
          : new Error('Failed to update ear selection'),
        {
          hook: 'useTonalMasker',
          operation: 'updateEarSelection',
        }
      );
    }
  };

  const updateCRToneDuration = (newDuration: number) => {
    crToneDurationRef.current = newDuration;
  };

  const updateCRGapDuration = (newGap: number) => {
    crGapDurationRef.current = newGap;
  };

  const updateCRFrequencySpread = (newSpread: number) => {
    crFrequencySpreadRef.current = newSpread;
    // If CR mode is playing, regenerate the tone set in place
    if (isPlaying && modulationTypeRef.current === 'cr') restartCR();
  };

  const updateCRCeiling = (ceiling: number) => {
    crCeilingRef.current = ceiling;
    // Rebuild the tone queue so the new placement takes effect at once
    if (isPlaying && modulationTypeRef.current === 'cr') restartCR();
  };

  const updateCRCyclesOn = (cycles: number) => {
    crCyclesOnRef.current = cycles;
  };

  const updateCRCyclesOff = (cycles: number) => {
    crCyclesOffRef.current = cycles;
  };

  const updateCRLoudnessBalance = (enabled: boolean) => {
    crLoudnessBalanceRef.current = enabled;
  };

  const updateRandomizeModulation = (enabled: boolean) => {
    randomizeModulationRef.current = enabled;
    if (enabled && isPlaying && modulationTypeRef.current !== 'cr') {
      startRandomization();
    } else {
      stopRandomization();
      // Reset to base values
      if (isPlaying && lfoRef.current) {
        lfoRef.current.frequency.value = modulationRateRef.current;
      }
    }
  };

  const updateModulationRateRange = (range: [number, number]) => {
    modulationRateRangeRef.current = range;
  };

  const updateModulationDepthRange = (range: [number, number]) => {
    modulationDepthRangeRef.current = range;
  };

  const updateRandomizationInterval = (interval: number) => {
    randomizationIntervalMsRef.current = interval;
    // Restart randomization if active
    if (randomizeModulationRef.current && isPlaying) {
      stopRandomization();
      startRandomization();
    }
  };

  const updateBackgroundSound = async (sound: BackgroundSound) => {
    backgroundSoundRef.current = sound;
    if (isPlaying) {
      stopBackgroundSound();
      if (sound !== 'none') {
        // Don't await - non-blocking
        startBackgroundSound().catch(() => {
          // Error already logged
        });
      }
    }
  };

  const updateBackgroundVolume = (volume: number) => {
    backgroundVolumeRef.current = volume;
    if (backgroundGainRef.current && audioContextRef.current) {
      backgroundGainRef.current.gain.setValueAtTime(
        volume / 100,
        audioContextRef.current.currentTime
      );
    }
  };

  /** The CR tone sounding at this moment, or null between tones and at rest. */
  const getActiveCRTone = (): number | null => {
    const ctx = audioContextRef.current;
    if (!ctx || !crPlayingRef.current) return null;
    const now = ctx.currentTime;
    const timeline = crTimelineRef.current;
    // Drop tones that have finished so the list stays short
    while (timeline.length && timeline[0].end < now) timeline.shift();
    const current = timeline[0];
    return current && current.start <= now ? current.freq : null;
  };

  return {
    isPlaying,
    getActiveCRTone,
    play,
    stop,
    toggle: () => (isPlaying ? stop() : play()),
    updateFrequency,
    updateModulationType,
    updateModulationRate,
    updateModulationDepth,
    updateVolume,
    updateWaveform,
    updateEarSelection,
    updateCRToneDuration,
    updateCRGapDuration,
    updateCRFrequencySpread,
    updateCRCeiling,
    updateCRCyclesOn,
    updateCRCyclesOff,
    updateCRLoudnessBalance,
    updateRandomizeModulation,
    updateModulationRateRange,
    updateModulationDepthRange,
    updateRandomizationInterval,
    updateBackgroundSound,
    updateBackgroundVolume,
    resumeAudioContext,
  };
}
