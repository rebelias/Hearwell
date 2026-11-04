import type { CSSProperties, ReactNode } from 'react';

/**
 * Sitenin imzası olan dikey ışık sütunları. Süs değil: her sütun bir frekans
 * bandı. Ana sayfada oktav bantlarını, Ton Maskesi'nde çalan tonları ve
 * işitme tavanını gösterir.
 */

export type SpectrumColumnState =
  | 'idle'
  | 'muted'
  | 'dead'
  | 'tone'
  | 'lit'
  | 'pulse';

export interface SpectrumColumn {
  /** Renk geçişinin başladığı yükseklik, yüzde. Küçük değer = daha çok ışık. */
  start: number;
  label?: string;
  state?: SpectrumColumnState;
  /** 'pulse' durumunda bir nabzın süresi, saniye */
  pulseSec?: number;
}

export interface SpectrumMarker {
  /** Bandın soldan yüzde konumu */
  left: number;
  kind: 'line' | 'ceiling';
  side: 'left' | 'right';
  /** Çizginin bandın tepesinden başladığı yer, piksel */
  top: number;
  label: ReactNode;
}

interface SpectrumBandProps {
  columns: SpectrumColumn[];
  markers?: SpectrumMarker[];
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  'data-testid'?: string;
}

export default function SpectrumBand({
  columns,
  markers = [],
  className = '',
  style,
  children,
  ...rest
}: SpectrumBandProps) {
  return (
    <section
      className={`spectrum ${className}`}
      style={style}
      data-testid={rest['data-testid']}
    >
      <div className="spectrum-cols" aria-hidden="true">
        {columns.map((c, i) => (
          <div
            key={i}
            className="spectrum-col"
            data-state={c.state ?? 'idle'}
            style={
              {
                '--s': `${c.start}%`,
                ...(c.pulseSec ? { '--pulse': `${c.pulseSec}s` } : {}),
              } as CSSProperties
            }
          >
            {c.label && (
              <span className="spectrum-col-label cap-label">{c.label}</span>
            )}
          </div>
        ))}
      </div>
      {markers.map((m, i) => (
        <div
          key={i}
          className="spectrum-marker cap-label"
          data-kind={m.kind === 'ceiling' ? 'ceiling' : undefined}
          data-side={m.side}
          style={{ left: `${m.left}%`, top: m.top }}
          aria-hidden="true"
        >
          <span>{m.label}</span>
        </div>
      ))}
      {children}
    </section>
  );
}

/** Kısa frekans etiketi: 6700 -> "6.7k", 500 -> "500" */
export function shortHz(f: number): string {
  if (f >= 1000) {
    const k = f / 1000;
    return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
  }
  return String(Math.round(f));
}
