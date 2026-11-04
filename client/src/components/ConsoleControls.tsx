import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import * as SliderPrimitive from '@radix-ui/react-slider';

/*
 * Konsol paneli yapı taşları. Spektrum bandının dilinde: koyu mürdüm zemin,
 * büyük harfli küçük etiketler, krem renkte büyük sayılar, gün batımı
 * renginde ince kaydırıcılar, bölmeler arasında saç teli çizgiler. Panel
 * iki temada da aynı kalır, band gibi.
 */

export const CONSOLE_BG = '#331827';

export function Console({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-2xl text-[#fbeee3] shadow-[0_24px_60px_-28px_rgba(58,28,42,0.65)] ${className}`}
      style={{ background: CONSOLE_BG }}
    >
      {children}
    </div>
  );
}

/** Bölmeleri saç teli çizgilerle ayıran ızgara */
export function ModuleGrid({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`grid gap-px bg-[#fbeee3]/[0.09] ${className}`}>
      {children}
    </div>
  );
}

/** Bölme başlığındaki simge: neyi ayarladığını bir bakışta söyler */
export type ModuleIcon = LucideIcon;

export function Module({
  label,
  icon: Icon,
  value,
  children,
  className = '',
}: {
  label: ReactNode;
  icon?: ModuleIcon;
  value?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  // Sıkı yerleşim: ad ve değer tek satırda, denetim hemen altında. Bölme
  // satırdaki en uzun bölme kadar uzasa bile içerik üstte toplu kalır.
  return (
    <div
      className={`flex min-w-0 flex-col gap-2 px-4 py-3 ${className}`}
      style={{ background: CONSOLE_BG }}
    >
      <div className="flex min-h-7 items-center gap-2">
        {Icon && (
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#efb079]/[0.14] text-[#efb079]">
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
        )}
        <span className="min-w-0 text-[14px] font-semibold leading-tight text-[#fff4ea]">
          {label}
        </span>
        {value != null && (
          <span className="tabular ml-auto shrink-0 text-[20px] font-medium leading-none tracking-tight text-[#fff4ea]">
            {value}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

export function Unit({ children }: { children: ReactNode }) {
  return (
    <span className="ml-0.5 text-[13px] font-normal text-[#fbeee3]/55">
      {children}
    </span>
  );
}

export function ConsoleSlider({
  value,
  onChange,
  min,
  max,
  step,
  label,
  zone,
  testId,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  label: string;
  /** Önerilen aralık: izin altında ince bir şerit */
  zone?: { from: number; to: number; text: string };
  testId?: string;
}) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <div className="relative">
      <SliderPrimitive.Root
        value={[value]}
        onValueChange={([v]) => onChange(v)}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        className="relative flex w-full touch-none select-none items-center py-1.5"
        data-testid={testId}
      >
        <SliderPrimitive.Track className="relative h-[3px] w-full grow overflow-hidden rounded-full bg-[#fbeee3]/15">
          <SliderPrimitive.Range className="absolute h-full bg-gradient-to-r from-[#e27b5c] to-[#efb079]" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block h-4 w-4 rounded-full bg-[#fff4ea] shadow-[0_0_0_4px_rgba(239,176,121,0.18)] transition-[box-shadow,transform] hover:scale-110 focus-visible:outline-none focus-visible:shadow-[0_0_0_6px_rgba(239,176,121,0.35)]" />
      </SliderPrimitive.Root>
      {zone && (
        <div
          className="pointer-events-none absolute top-[calc(50%+7px)] h-[2px] rounded-full bg-[#efb079]/60"
          style={{
            left: `${pct(zone.from)}%`,
            width: `${pct(zone.to) - pct(zone.from)}%`,
          }}
        >
          <span className="cap-label absolute left-1/2 top-1.5 -translate-x-1/2 whitespace-nowrap !text-[10px] text-[#efb079]/80">
            {zone.text}
          </span>
        </div>
      )}
    </div>
  );
}

/** Büyük harfli, birbirine bitişik seçim düğmeleri */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testIdPrefix,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  testIdPrefix?: string;
}) {
  return (
    <div
      className="inline-flex w-full rounded-full border border-[#fbeee3]/20 p-0.5"
      role="radiogroup"
    >
      {options.map(o => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`cap-label flex-1 whitespace-nowrap rounded-full px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
              active
                ? 'bg-[#fff4ea] text-[#3a1c2a]'
                : 'text-[#fbeee3]/70 hover:text-white'
            }`}
            data-testid={
              testIdPrefix ? `${testIdPrefix}-${o.value}` : undefined
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Elle yazılabilen büyük değer: perde ve tavan için */
export function ValueInput({
  value,
  onChange,
  min,
  max,
  step,
  label,
  placeholder,
  unit,
  testId,
}: {
  value: number | '';
  onChange: (raw: string) => void;
  min: number;
  max: number;
  step: number;
  label: string;
  placeholder?: string;
  unit?: string;
  testId?: string;
}) {
  return (
    <div className="flex items-baseline">
      <input
        type="number"
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        style={{
          width: `${Math.max(String(value || placeholder || '').length, 3) + 0.4}ch`,
        }}
        className="tabular border-b border-[#fbeee3]/20 bg-transparent text-right text-[20px] font-medium leading-none tracking-tight text-[#fff4ea] [appearance:textfield] placeholder:text-[#fbeee3]/40 focus:border-[#efb079] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        data-testid={testId}
      />
      {unit && value !== '' && <Unit>{unit}</Unit>}
    </div>
  );
}

/* ---------- çizimler ---------- */

const toPath = (pts: [number, number][]) =>
  pts
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');

/** Çalma biçiminin zaman içindeki şekli, 64x24 */
export function modeGlyphPath(mode: 'am' | 'fm' | 'both' | 'cr'): string {
  if (mode === 'cr') {
    // Dört kısa ton, farklı perdelerde, sırayla
    return [
      [3, 16],
      [19, 7],
      [35, 13],
      [51, 4],
    ]
      .map(([x, y]) => `M${x} ${y} H${x + 10}`)
      .join(' ');
  }
  const pts: [number, number][] = [];
  let phase = 0;
  for (let x = 0; x <= 64; x += 0.5) {
    const env =
      mode === 'fm'
        ? 8
        : 2.5 +
          7.5 * (0.5 + 0.5 * Math.sin((x / 64) * Math.PI * 3 - Math.PI / 2));
    const freq =
      mode === 'am'
        ? 0.9
        : 0.45 + 0.75 * (0.5 + 0.5 * Math.sin((x / 64) * Math.PI * 2));
    phase += freq * 0.5;
    pts.push([x, 12 + env * Math.sin(phase)]);
  }
  return toPath(pts);
}

/** Ses renginin dalga şekli, 28x16 */
export function waveGlyphPath(
  type: 'sine' | 'square' | 'triangle' | 'sawtooth' | 'filtered' | 'noise'
): string {
  switch (type) {
    case 'square':
      return 'M1 12 H7.5 V4 H14 V12 H20.5 V4 H27';
    case 'triangle':
      return 'M1 12 L7.5 4 L14 12 L20.5 4 L27 12';
    case 'sawtooth':
      return 'M1 12 L13 4 V12 L25 4 V12';
    case 'noise': {
      const ys = [9, 5, 11, 7, 13, 4, 10, 6, 12, 8, 3, 11, 7, 10, 5, 12, 8];
      return toPath(ys.map((y, i) => [1 + (i * 26) / (ys.length - 1), y]));
    }
    case 'filtered': {
      const pts: [number, number][] = [];
      for (let x = 1; x <= 27; x += 0.5)
        pts.push([
          x,
          8 - 4 * Math.tanh(2.2 * Math.sin(((x - 1) / 13) * Math.PI * 2)),
        ]);
      return toPath(pts);
    }
    default: {
      const pts: [number, number][] = [];
      for (let x = 1; x <= 27; x += 0.5)
        pts.push([x, 8 - 4 * Math.sin(((x - 1) / 13) * Math.PI * 2)]);
      return toPath(pts);
    }
  }
}
