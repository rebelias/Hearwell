import { useState, useEffect, useRef, Fragment } from 'react';
import {
  Play,
  Download,
  Settings,
  Check,
  X,
  RotateCcw,
  Ear,
  AudioWaveform,
  Gauge,
  Grid3x3,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useAudiometerEngine } from '@/hooks/useAudiometerEngine';
import { useTranslation } from 'react-i18next';
import AudiogramChart from '@/components/AudiogramChart';
import CalibrationModal from '@/components/CalibrationModal';
import AudiogramInterpretation from '@/components/AudiogramInterpretation';
import SEO from '@/components/SEO';
import SpectrumBand, { type SpectrumColumn } from '@/components/SpectrumBand';
import {
  Console,
  ModuleGrid,
  Module,
  Segmented,
  CONSOLE_BG,
} from '@/components/ConsoleControls';

type EarSelection = 'both' | 'left' | 'right';
type CellState = 'untested' | 'playing' | 'played' | 'heard' | 'not_heard';
type ToneType = 'pure' | 'warble';

export default function Audiometer() {
  const { t } = useTranslation(['audiometer', 'common']);
  const [earSelection, setEarSelection] = useState<EarSelection>('both');
  const [testResults, setTestResults] = useState<
    Record<EarSelection, Record<string, CellState>>
  >({
    both: {},
    left: {},
    right: {},
  });
  const [toneType, setToneType] = useState<ToneType>('pure');
  const [showCalibration, setShowCalibration] = useState(() => {
    const calibrated = localStorage.getItem('audiometer-calibrated');
    return calibrated === null; // First time user
  });
  // On a first visit straight to this page the disclaimer is still open;
  // ask for calibration only after it has been accepted. Read on every
  // render: accepting it re-renders the whole app, including this page.
  const disclaimerAccepted =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (typeof window !== 'undefined' && (window as any).__TEST_MODE__) ||
    localStorage.getItem('hearwell-disclaimer-accepted') === 'true';

  const [calibrationOffset, setCalibrationOffset] = useState(() => {
    const savedCalibration = localStorage.getItem('audiometer-calibration');
    return savedCalibration ? parseInt(savedCalibration, 10) / 100 : 1.0;
  });

  const [isCalibrated, setIsCalibrated] = useState(() => {
    return localStorage.getItem('audiometer-calibrated') === 'true';
  });

  const { toast } = useToast();
  const audioEngine = useAudiometerEngine();
  const cancelTokenRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      audioEngine.cleanup();
    };
  }, []);

  const frequencies = [250, 500, 1000, 2000, 4000, 6000, 8000, 10000];
  const volumes = [-10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  const handlePlaySound = async (freq: number, vol: number) => {
    const key = `${freq}-${vol}`;
    const currentState = testResults[earSelection][key] || 'untested';

    // Don't play if already playing
    if (currentState === 'playing') return;

    const currentToken = cancelTokenRef.current;
    setTestResults(prev => ({
      ...prev,
      [earSelection]: { ...prev[earSelection], [key]: 'playing' },
    }));
    await audioEngine.playTone(
      freq,
      vol,
      earSelection,
      1000,
      toneType,
      calibrationOffset
    );

    if (cancelTokenRef.current === currentToken) {
      // After playing, mark as 'played' (unless already 'heard')
      const newState = currentState === 'heard' ? 'heard' : 'played';
      setTestResults(prev => ({
        ...prev,
        [earSelection]: { ...prev[earSelection], [key]: newState },
      }));
    }
  };

  const handleMarkHeard = (freq: number, vol: number) => {
    const key = `${freq}-${vol}`;
    const currentState = testResults[earSelection][key] || 'untested';

    // Toggle: if already heard, unmark it (but keep as played)
    if (currentState === 'heard') {
      setTestResults(prev => ({
        ...prev,
        [earSelection]: { ...prev[earSelection], [key]: 'played' },
      }));
      return;
    }

    // Mark as heard
    setTestResults(prev => ({
      ...prev,
      [earSelection]: { ...prev[earSelection], [key]: 'heard' },
    }));

    // Clear quieter volumes that were marked as played but not heard
    const volIndex = volumes.indexOf(vol);
    for (let i = 0; i < volIndex; i++) {
      const lowerVolKey = `${freq}-${volumes[i]}`;
      const lowerState = testResults[earSelection][lowerVolKey];
      // Only clear if it was just 'played' (not 'heard')
      if (lowerState === 'played') {
        setTestResults(prev => {
          const newEarResults = { ...prev[earSelection] };
          delete newEarResults[lowerVolKey];
          return { ...prev, [earSelection]: newEarResults };
        });
      }
    }
  };

  const handleMarkNotHeard = (freq: number, vol: number) => {
    const key = `${freq}-${vol}`;
    const currentState = testResults[earSelection][key] || 'untested';

    // Toggle: if already not_heard, unmark it (but keep as played)
    if (currentState === 'not_heard') {
      setTestResults(prev => ({
        ...prev,
        [earSelection]: { ...prev[earSelection], [key]: 'played' },
      }));
      return;
    }

    // Mark as not heard
    setTestResults(prev => ({
      ...prev,
      [earSelection]: { ...prev[earSelection], [key]: 'not_heard' },
    }));
  };

  const handleCalibrationComplete = (calibrationValue: number) => {
    setCalibrationOffset(calibrationValue);
    setIsCalibrated(true);
    setShowCalibration(false);
    toast({
      title: t('audiometer:calibrationComplete'),
      description: t('audiometer:calibrationCompleteDesc'),
    });
  };

  const handleRecalibrate = () => {
    setShowCalibration(true);
  };

  const clearResults = () => {
    cancelTokenRef.current++;
    audioEngine.stop();
    setTestResults(prev => ({
      ...prev,
      [earSelection]: {},
    }));
    toast({
      title: t('audiometer:resultsCleared'),
      description: t('audiometer:resultsClearedDesc'),
    });
  };

  const handleDownload = () => {
    // Validate that test is complete
    if (!isTestComplete()) {
      toast({
        title: t('audiometer:testIncomplete'),
        description: t('audiometer:testIncompleteDesc', {
          total: frequencies.length,
          completed: progress.completed,
        }),
        variant: 'destructive',
      });
      return;
    }
    const getLowestHeardVolume = (freq: number): number | null => {
      const earResults = testResults[earSelection];
      for (const vol of volumes) {
        const key = `${freq}-${vol}`;
        if (earResults[key] === 'heard') {
          return vol;
        }
      }
      return null;
    };

    const wasTested = (freq: number): boolean => {
      const earResults = testResults[earSelection];
      return volumes.some(vol => {
        const key = `${freq}-${vol}`;
        const state = earResults[key];
        return state === 'heard' || state === 'not_heard' || state === 'played';
      });
    };

    const wasNotHeard = (freq: number): boolean => {
      const earResults = testResults[earSelection];
      // Check if user marked any volume as "not heard" and didn't mark any as "heard"
      const hasNotHeard = volumes.some(vol => {
        const key = `${freq}-${vol}`;
        return earResults[key] === 'not_heard';
      });
      const hasHeard = volumes.some(vol => {
        const key = `${freq}-${vol}`;
        return earResults[key] === 'heard';
      });
      return hasNotHeard && !hasHeard;
    };

    // Get calibration info
    const calibrationVolume = localStorage.getItem('audiometer-calibration');
    const isCalibrated =
      localStorage.getItem('audiometer-calibrated') === 'true';

    // Format date and time
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

    // Format ear selection
    const earLabel =
      earSelection === 'both'
        ? 'Both Ears'
        : earSelection === 'left'
          ? 'Left Ear'
          : 'Right Ear';

    // Build comprehensive CSV report with better formatting
    let csvContent = '';

    // Add BOM for UTF-8 to ensure proper Excel display
    csvContent += '\ufeff';

    // Header Section with visual separation
    csvContent +=
      '═══════════════════════════════════════════════════════════════\n';
    csvContent += '                    HEARWELL AUDIOGRAM TEST RESULTS\n';
    csvContent +=
      '═══════════════════════════════════════════════════════════════\n';
    csvContent += '\n';

    // Test Information Section
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += 'TEST INFORMATION\n';
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += `Date:,"${dateStr}"\n`;
    csvContent += `Time:,"${timeStr}"\n`;
    csvContent += `Ear Tested:,"${earLabel}"\n`;
    csvContent += `Tone Type:,"${toneType === 'pure' ? 'Pure Tone' : 'Warble Tone'}"\n`;
    csvContent += `Calibration:,"${isCalibrated ? `Yes (Volume: ${calibrationVolume}%)` : 'No'}"\n`;
    csvContent += '\n';
    csvContent += '\n';

    // Results Summary Section
    const heardCount = frequencies.filter(
      freq => getLowestHeardVolume(freq) !== null
    ).length;
    const notHeardCount = frequencies.filter(freq => wasNotHeard(freq)).length;
    const testedCount = frequencies.filter(freq => wasTested(freq)).length;

    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += 'TEST SUMMARY\n';
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += `Total Frequencies Tested:,"${testedCount} of ${frequencies.length}"\n`;
    csvContent += `Frequencies with Hearing Threshold:,"${heardCount}"\n`;
    csvContent += `Frequencies Not Heard:,"${notHeardCount}"\n`;
    csvContent += `Frequencies Not Tested:,"${frequencies.length - testedCount}"\n`;
    csvContent += '\n';
    csvContent += '\n';

    // Detailed Results Table - Show ALL frequencies with clear status
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += 'DETAILED RESULTS - ALL FREQUENCIES\n';
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += '\n';
    csvContent +=
      '"Frequency (Hz)","Hearing Threshold (dB)","Status","Notes"\n';

    frequencies.forEach(freq => {
      const threshold = getLowestHeardVolume(freq);
      let status = '';
      let notes = '';

      if (threshold !== null) {
        status = 'HEARD';
        notes = `Sound was heard at ${threshold} dB or quieter`;
      } else if (wasNotHeard(freq)) {
        status = 'NOT HEARD';
        notes = 'Sound was not heard at any tested volume level';
      } else {
        status = 'NOT TESTED';
        notes = 'This frequency was not tested';
      }

      const thresholdStr = threshold !== null ? threshold.toString() : 'N/A';
      csvContent += `"${freq}","${thresholdStr}","${status}","${notes}"\n`;
    });

    csvContent += '\n';
    csvContent += '\n';

    // Notes Section - use single quotes to prevent Excel formula interpretation
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += 'UNDERSTANDING YOUR RESULTS\n';
    csvContent +=
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    csvContent += '\n';
    csvContent +=
      ',"Hearing Threshold is the quietest volume (in dB) where you could hear the tone."\n';
    csvContent +=
      ',"Lower dB values indicate better hearing at that frequency."\n';
    csvContent += '\n';
    csvContent += ',"Interpretation Guide:"\n';
    csvContent += ',"- 0 to 20 dB: Normal hearing"\n';
    csvContent += ',"- 21 to 40 dB: Mild hearing loss"\n';
    csvContent += ',"- 41 to 60 dB: Moderate hearing loss"\n';
    csvContent += ',"- 61 to 80 dB: Severe hearing loss"\n';
    csvContent += ',"- 81+ dB: Profound hearing loss"\n';
    csvContent += '\n';
    csvContent += '\n';

    // Prominent Disclaimer Section - properly quoted to prevent Excel formula errors
    csvContent +=
      '═══════════════════════════════════════════════════════════════\n';
    csvContent += '                    IMPORTANT MEDICAL DISCLAIMER\n';
    csvContent +=
      '═══════════════════════════════════════════════════════════════\n';
    csvContent += '\n';
    csvContent +=
      ',"WARNING: This test is for informational and educational purposes only."\n';
    csvContent += '\n';
    csvContent += ',"NOT A MEDICAL DEVICE:"\n';
    csvContent +=
      ',"- This test is NOT a medical device and does NOT provide medical diagnosis."\n';
    csvContent +=
      ',"- Results are NOT a substitute for professional audiological evaluation."\n';
    csvContent +=
      ',"- Accuracy may vary based on equipment, environment, and user factors."\n';
    csvContent += '\n';
    csvContent += ',"CONSULT A PROFESSIONAL:"\n';
    csvContent +=
      ',"- If you experience hearing loss, tinnitus, or any hearing-related symptoms,"\n';
    csvContent +=
      ',"  you MUST consult a qualified audiologist or healthcare provider immediately."\n';
    csvContent +=
      ',"- Do NOT use these results to self-diagnose or self-treat any medical condition."\n';
    csvContent +=
      ',"- For accurate diagnosis and treatment, professional medical evaluation is essential."\n';
    csvContent += '\n';
    csvContent += ',"LIMITATION OF LIABILITY:"\n';
    csvContent +=
      ',"- You assume full responsibility for your use of this tool."\n';
    csvContent +=
      ',"- The developers and operators of HearWell are NOT liable for any damages,"\n';
    csvContent +=
      ',"  injuries, or losses resulting from your use of these tools."\n';
    csvContent +=
      ',"- By using this tool, you acknowledge that you understand and accept these risks."\n';
    csvContent += '\n';
    csvContent +=
      '═══════════════════════════════════════════════════════════════\n';
    csvContent += `,"Report Generated: ${dateStr} at ${timeStr}"\n`;
    csvContent += ',"For more information, visit: https://hearwell.life"\n';
    csvContent +=
      '═══════════════════════════════════════════════════════════════\n';

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const timestamp = now.toISOString().split('T')[0].replace(/-/g, '');
    link.download = `hearwell-audiogram-${timestamp}-${earSelection}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast({
      title: t('audiometer:downloadResults'),
      description: t(
        'audiometer:downloadResultsDesc',
        'Your comprehensive audiogram report has been saved'
      ),
    });
  };

  // Removed - buttons handle their own styling now

  // Calculate progress - a frequency is "completed" if user has marked it as heard OR not_heard
  const getProgress = () => {
    const earResults = testResults[earSelection];
    const completedFrequencies = frequencies.filter(freq => {
      // Check if user has marked any volume as "heard" OR "not_heard" for this frequency
      return volumes.some(vol => {
        const key = `${freq}-${vol}`;
        return earResults[key] === 'heard' || earResults[key] === 'not_heard';
      });
    }).length;
    return {
      completed: completedFrequencies,
      total: frequencies.length,
      percentage: Math.round((completedFrequencies / frequencies.length) * 100),
    };
  };

  // Check if test is complete - all frequencies must be tested (heard or not_heard)
  const isTestComplete = () => {
    const earResults = testResults[earSelection];
    return frequencies.every(freq => {
      return volumes.some(vol => {
        const key = `${freq}-${vol}`;
        return earResults[key] === 'heard' || earResults[key] === 'not_heard';
      });
    });
  };

  const progress = getProgress();

  /* ---------- rehberli akış ----------
   * Eski tahta 96 hücre ve 288 küçük düğmeydi. Artık tek frekans, tek seviye,
   * tek soru: duyduysan sıradaki ses daha kısık, duymadıysan daha yüksek.
   * Eşik bulununca sıradaki frekansa geçer. Veri aynı yapıda tutuluyor, bu
   * yüzden grafik, yorum ve dosya indirme değişmeden çalışıyor.
   */
  const ORDER = [1000, 2000, 4000, 6000, 8000, 10000, 500, 250];
  const START_LEVEL = 30;
  const [activeFreq, setActiveFreq] = useState(1000);
  const [levelOf, setLevelOf] = useState<Record<number, number>>({});
  const [pending, setPending] = useState<{
    f: number;
    v: number;
    n: number;
  } | null>(null);
  const [lastDone, setLastDone] = useState<{
    f: number;
    level: number | null;
  } | null>(null);

  const results = testResults[earSelection];
  const stateAt = (f: number, v: number): CellState =>
    results[`${f}-${v}`] || 'untested';
  const activeLevel = levelOf[activeFreq] ?? START_LEVEL;
  const activeState = stateAt(activeFreq, activeLevel);
  const busy = activeState === 'playing';
  const canAnswer =
    activeState === 'played' ||
    activeState === 'heard' ||
    activeState === 'not_heard';

  const thresholdOf = (f: number): number | null => {
    for (const v of volumes) if (stateAt(f, v) === 'heard') return v;
    return null;
  };
  const isBracketed = (f: number) => {
    const th = thresholdOf(f);
    if (th === null)
      return stateAt(f, volumes[volumes.length - 1]) === 'not_heard';
    const i = volumes.indexOf(th);
    return i === 0 || stateAt(f, volumes[i - 1]) === 'not_heard';
  };
  const allDone = ORDER.every(isBracketed);

  // Bir cevaptan sonra sıradaki sesi kendiliğinden çal: kullanıcı yalnızca cevaplar
  useEffect(() => {
    if (!pending) return;
    const id = window.setTimeout(
      () => handlePlaySound(pending.f, pending.v),
      650
    );
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const answer = (heard: boolean) => {
    if (!canAnswer) return;
    const f = activeFreq;
    const v = activeLevel;
    if (heard && activeState !== 'heard') handleMarkHeard(f, v);
    if (!heard && activeState !== 'not_heard') handleMarkNotHeard(f, v);

    const i = volumes.indexOf(v);
    let done = false;
    let next = v;
    if (heard) {
      if (i === 0 || stateAt(f, volumes[i - 1]) === 'not_heard') done = true;
      else next = volumes[i - 1];
    } else {
      if (i === volumes.length - 1 || stateAt(f, volumes[i + 1]) === 'heard')
        done = true;
      else next = volumes[i + 1];
    }

    if (!done) {
      setLevelOf(prev => ({ ...prev, [f]: next }));
      setPending(p => ({ f, v: next, n: (p?.n ?? 0) + 1 }));
      return;
    }

    const threshold = heard
      ? v
      : i === volumes.length - 1
        ? null
        : volumes[i + 1];
    setLastDone({ f, level: threshold });
    const nextFreq = ORDER.find(x => x !== f && !isBracketed(x));
    if (nextFreq !== undefined) {
      setActiveFreq(nextFreq);
      setPending(p => ({
        f: nextFreq,
        v: levelOf[nextFreq] ?? START_LEVEL,
        n: (p?.n ?? 0) + 1,
      }));
    }
  };

  const selectCell = (f: number, v: number) => {
    setActiveFreq(f);
    setLevelOf(prev => ({ ...prev, [f]: v }));
  };

  /* ---------- band: 8 test frekansı ---------- */
  const columns: SpectrumColumn[] = frequencies.map(f => {
    const th = thresholdOf(f);
    const bracketed = isBracketed(f);
    const label = f >= 1000 ? `${f / 1000}k` : String(f);
    if (f === activeFreq) {
      return {
        start: th !== null ? 22 + ((th + 10) / 110) * 46 : 46,
        label,
        state: busy ? 'lit' : 'tone',
      };
    }
    if (bracketed && th === null) return { start: 70, label, state: 'dead' };
    if (th !== null)
      return {
        start: Math.round(22 + ((th + 10) / 110) * 46),
        label,
        state: 'idle',
      };
    return { start: 62, label, state: 'muted' };
  });

  const earWord = t(`audiometer:${earSelection}`);
  const toneWord = t(`audiometer:${toneType}`);

  return (
    <>
      <SEO pageName="audiometer" path="/audiometer" />
      <CalibrationModal
        open={showCalibration && disclaimerAccepted}
        onCalibrationComplete={handleCalibrationComplete}
      />

      <SpectrumBand
        columns={columns}
        className="labels-raised h-[300px]"
        data-testid="audiometer-band"
      >
        <div className="relative z-[2] mx-auto max-w-5xl px-4 pt-5 sm:px-6">
          <h1 className="cap-label text-[#fbeee3]/85" data-testid="page-title">
            {t('audiometer:title')}
          </h1>
          <div className="mt-5 flex items-center gap-5 sm:gap-7">
            <button
              type="button"
              onClick={() => handlePlaySound(activeFreq, activeLevel)}
              disabled={busy}
              aria-label={t('audiometer:playSound')}
              title={t('audiometer:playSound')}
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[#fff0e6]/60 bg-[#fff0e6]/10 text-white transition-colors hover:bg-[#fff0e6]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
              data-testid="button-play-pause"
            >
              <Play className="ml-1 h-6 w-6" />
            </button>
            <div className="min-w-0">
              <div className="tabular text-[44px] font-semibold leading-none tracking-tight text-[#fff4ea] sm:text-[56px]">
                {activeFreq}
                <span className="ml-1.5 text-xl font-medium text-[#fff4ea]/80 sm:text-2xl">
                  Hz
                </span>
              </div>
              <div className="cap-label mt-2.5 text-[#fbeee3]/85">
                {activeLevel} dB · {earWord} · {toneWord}
              </div>
            </div>
          </div>
        </div>
      </SpectrumBand>

      <div className="relative z-[3] mx-auto -mt-12 max-w-5xl px-4 pb-10 sm:px-6">
        <Console>
          {/* Asıl iş: tek soru, iki büyük cevap */}
          <div className="grid gap-px bg-[#fbeee3]/[0.09] lg:grid-cols-[1.5fr_1fr]">
            <div
              className="flex flex-col gap-3 px-4 py-4 sm:px-5"
              style={{ background: CONSOLE_BG }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[17px] font-semibold text-[#fff4ea]">
                  {allDone ? t('audiometer:allDone') : t('audiometer:question')}
                </span>
                <button
                  type="button"
                  onClick={() => handlePlaySound(activeFreq, activeLevel)}
                  disabled={busy}
                  className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-[#efb079] hover:text-[#fff4ea] disabled:opacity-50"
                  data-testid="button-replay"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('audiometer:replay')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => answer(true)}
                  disabled={!canAnswer || busy}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#e27b5c] text-[15px] font-semibold text-[#2a120c] transition-colors hover:bg-[#efb079] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] disabled:cursor-not-allowed disabled:opacity-35"
                  data-testid="answer-heard"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('audiometer:heard')}
                </button>
                <button
                  type="button"
                  onClick={() => answer(false)}
                  disabled={!canAnswer || busy}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#fbeee3]/30 text-[15px] font-semibold text-[#fff4ea] transition-colors hover:border-[#fbeee3]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] disabled:cursor-not-allowed disabled:opacity-35"
                  data-testid="answer-not-heard"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t('audiometer:notHeard')}
                </button>
              </div>
              <p className="text-[12.5px] text-[#fbeee3]/60">
                {!canAnswer && !busy
                  ? t('audiometer:playFirst')
                  : t('audiometer:stepHint')}
              </p>
            </div>

            <div
              className="flex flex-col gap-2 px-4 py-4 sm:px-5"
              style={{ background: CONSOLE_BG }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-semibold text-[#fff4ea]">
                  {t('audiometer:progressLabel')}
                </span>
                <span className="tabular text-[20px] text-[#fff4ea]">
                  {ORDER.filter(isBracketed).length}
                  <span className="text-[13px] text-[#fbeee3]/55">
                    /{ORDER.length}
                  </span>
                </span>
              </div>
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#fbeee3]/15">
                <div
                  className="h-full bg-gradient-to-r from-[#e27b5c] to-[#efb079] transition-[width] duration-300"
                  style={{
                    width: `${(ORDER.filter(isBracketed).length / ORDER.length) * 100}%`,
                  }}
                />
              </div>
              {lastDone && (
                <p className="text-[12.5px] text-[#fbeee3]/70">
                  {lastDone.f} Hz:{' '}
                  {lastDone.level === null
                    ? t('audiometer:notHeard')
                    : t('audiometer:doneFreq', { level: lastDone.level })}
                </p>
              )}
            </div>
          </div>

          <ModuleGrid className="grid-cols-1 border-t border-[#fbeee3]/[0.09] sm:grid-cols-3">
            <Module icon={Ear} label={t('audiometer:earSelection')}>
              <Segmented
                value={earSelection}
                onChange={setEarSelection}
                testIdPrefix="button-test"
                options={(['left', 'both', 'right'] as const).map(e => ({
                  value: e,
                  label: t(`audiometer:${e}`),
                }))}
              />
            </Module>
            <Module icon={AudioWaveform} label={t('audiometer:toneType')}>
              <Segmented
                value={toneType}
                onChange={setToneType}
                testIdPrefix="button-tone"
                options={(['pure', 'warble'] as const).map(v => ({
                  value: v,
                  label: t(`audiometer:${v}`),
                }))}
              />
            </Module>
            <Module icon={Gauge} label={t('audiometer:calibration')}>
              <button
                type="button"
                onClick={handleRecalibrate}
                className="cap-label inline-flex h-9 w-full items-center justify-center gap-2 rounded-full border border-[#fbeee3]/20 text-[#fbeee3]/80 transition-colors hover:border-[#efb079] hover:text-white"
                data-testid="button-recalibrate"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                {isCalibrated
                  ? t('audiometer:recalibrate')
                  : t('audiometer:calibrate')}
              </button>
            </Module>
          </ModuleGrid>

          {/* Genel görünüm: her deneme bir nokta. Tıklayınca o frekans ve
              seviyeye geçer; elle test etmek isteyen için. */}
          <div className="border-t border-[#fbeee3]/[0.09] px-4 py-3 sm:px-5">
            <div className="mb-2 flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-md bg-[#efb079]/[0.14] text-[#efb079]">
                <Grid3x3
                  className="h-3.5 w-3.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </span>
              <span className="text-[14px] font-semibold text-[#fff4ea]">
                {t('audiometer:overview')}
              </span>
              <span className="cap-label ml-auto text-[#fbeee3]/45">dB</span>
            </div>
            <div className="grid grid-cols-[40px_repeat(8,1fr)] gap-x-1 gap-y-[3px]">
              <span />
              {frequencies.map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFreq(f)}
                  className={`cap-label rounded py-1 text-center !text-[10.5px] transition-colors ${
                    f === activeFreq
                      ? 'bg-[#fff4ea] text-[#3a1c2a]'
                      : 'text-[#fbeee3]/60 hover:text-white'
                  }`}
                  data-testid={`freq-${f}`}
                >
                  {f >= 1000 ? `${f / 1000}k` : f}
                </button>
              ))}
              {volumes.map(v => (
                <Fragment key={v}>
                  <span className="tabular text-right text-[10px] leading-[14px] text-[#fbeee3]/45">
                    {v}
                  </span>
                  {frequencies.map(f => {
                    const s = stateAt(f, v);
                    const active = f === activeFreq && v === activeLevel;
                    return (
                      <button
                        key={`${f}-${v}`}
                        type="button"
                        onClick={() => selectCell(f, v)}
                        title={`${f} Hz · ${v} dB`}
                        aria-label={`${f} Hz ${v} dB`}
                        className={`mx-auto grid h-[14px] w-full max-w-[44px] place-items-center rounded-sm transition-colors ${
                          active ? 'ring-1 ring-[#fff4ea]' : ''
                        } ${f === activeFreq ? 'bg-[#fbeee3]/[0.06]' : 'hover:bg-[#fbeee3]/[0.06]'}`}
                        data-testid={`cell-${f}-${v}`}
                      >
                        <span
                          className={`block rounded-full ${
                            s === 'heard'
                              ? 'h-2 w-2 bg-[#efb079]'
                              : s === 'not_heard'
                                ? 'h-2 w-2 border border-[#e27b5c]/80'
                                : s === 'playing'
                                  ? 'h-2 w-2 animate-pulse bg-[#fff4ea]'
                                  : s === 'played'
                                    ? 'h-1.5 w-1.5 bg-[#fbeee3]/50'
                                    : 'h-1 w-1 bg-[#fbeee3]/15'
                          }`}
                        />
                      </button>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
        </Console>
      </div>

      {/* Sonuçlar */}
      <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight">
            {t('audiometer:testResults')}
          </h2>
          {progress.completed > 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={clearResults}
                className="inline-flex h-9 items-center rounded-full border px-4 text-[14px] font-medium hover:border-foreground/40"
                data-testid="button-clear"
              >
                {t('audiometer:clearResults')}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!isTestComplete()}
                title={
                  !isTestComplete()
                    ? t('audiometer:testIncompleteDesc', {
                        total: frequencies.length,
                        completed: progress.completed,
                      })
                    : t('audiometer:downloadResults')
                }
                className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
                data-testid="button-download"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('audiometer:downloadResults')}
                {!isTestComplete() &&
                  ` (${progress.completed}/${frequencies.length})`}
              </button>
            </div>
          )}
        </div>
        {progress.completed > 0 ? (
          <div className="mt-6 space-y-6">
            <div className="max-w-3xl space-y-1 text-[14px] text-muted-foreground">
              <p>{t('audiometer:chartDescription')}</p>
              <p>{t('audiometer:chartHowToRead')}</p>
            </div>
            <AudiogramChart
              testResults={testResults[earSelection]}
              frequencies={frequencies}
              volumes={volumes}
            />
            <AudiogramInterpretation
              testResults={testResults[earSelection]}
              frequencies={frequencies}
              volumes={volumes}
            />
          </div>
        ) : (
          <p className="mt-6 text-[15px] text-muted-foreground">
            {t('audiometer:guidePrompt')}
          </p>
        )}
      </section>
    </>
  );
}
