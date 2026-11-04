import type { ReactNode } from 'react';
import SpectrumBand, { type SpectrumColumn } from '@/components/SpectrumBand';

/*
 * İçerik sayfalarının başlığı: araç sayfalarıyla aynı spektrum bandı, daha
 * kısa. Sütunların ışığı alçakta başlıyor ki başlık mürdüm zeminde okunsun.
 * Altındaki sayfa bandın krem renkli kenarına biner, araçlardaki konsol gibi.
 */
export default function PageHeader({
  eyebrow,
  title,
  subtitle,
  seed = 1,
  wide = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  seed?: number;
  wide?: boolean;
}) {
  const columns: SpectrumColumn[] = Array.from({ length: 18 }, (_, k) => ({
    start: Math.round(
      64 + 9 * Math.sin(k * 0.75 + seed) + 4 * Math.sin(k * 1.9 + seed * 2)
    ),
  }));
  return (
    <SpectrumBand columns={columns} className="h-[280px]">
      <div
        className={`relative z-[2] mx-auto px-4 pt-9 sm:px-6 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}
      >
        {eyebrow && (
          <div className="cap-label text-[#fbeee3]/75">{eyebrow}</div>
        )}
        <h1 className="mt-3 text-[clamp(32px,5vw,50px)] font-semibold leading-[1.05] tracking-tight text-[#fff4ea]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-[#fbeee3]/85">
            {subtitle}
          </p>
        )}
      </div>
    </SpectrumBand>
  );
}

export function PageSheet({
  children,
  className = '',
  wide = false,
}: {
  children: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={`relative z-[3] mx-auto -mt-12 px-4 pb-16 sm:px-6 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}
    >
      <div
        className={`page-sheet rounded-2xl border bg-card px-5 py-7 shadow-[0_24px_60px_-30px_rgba(58,28,42,0.45)] sm:px-9 sm:py-9 ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
