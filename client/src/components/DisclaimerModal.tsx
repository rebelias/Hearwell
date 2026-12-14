import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Scale, ShieldAlert, Stethoscope } from 'lucide-react';
import { DocCallout, DocPoints, DocSection } from '@/components/DocBlocks';
import { useTranslation } from 'react-i18next';
import SpectrumBand, { type SpectrumColumn } from '@/components/SpectrumBand';

interface DisclaimerModalProps {
  onAccept?: () => void;
}

/*
 * First-visit disclaimer. It is a document, so it looks like the site's
 * content pages: a short spectrum band carrying the title, then a cream sheet.
 * The legal text itself is unchanged.
 */

// Light starts low in the columns so the title reads on plum
const BAND: SpectrumColumn[] = Array.from({ length: 16 }, (_, k) => ({
  start: Math.round(58 + 8 * Math.sin(k * 0.8 + 3) + 4 * Math.sin(k * 1.7)),
}));

export default function DisclaimerModal({ onAccept }: DisclaimerModalProps) {
  const { t } = useTranslation(['disclaimer', 'common']);
  // Initialize from localStorage to avoid setState in useEffect
  const [open, setOpen] = useState(() => {
    // Check if we're in test mode (E2E tests)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (typeof window !== 'undefined' && (window as any).__TEST_MODE__) {
      return false;
    }
    const hasAccepted = localStorage.getItem('hearwell-disclaimer-accepted');
    return !hasAccepted;
  });

  const handleAccept = () => {
    localStorage.setItem('hearwell-disclaimer-accepted', 'true');
    setOpen(false);
    // Notify parent that disclaimer was accepted
    if (onAccept) {
      onAccept();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={() => {
        // Prevent closing without accepting - block all interactions
      }}
      modal={true}
    >
      <DialogContent
        overlayClassName="z-[9998] bg-[#1f0e17]/75"
        className="z-[9999] flex max-h-[min(calc(100dvh-24px),820px)] w-[calc(100%-32px)] max-w-2xl flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-card p-0 shadow-[0_30px_80px_-30px_rgba(31,14,23,0.8)] sm:rounded-2xl [&>button:last-child]:hidden"
        onPointerDownOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => e.preventDefault()}
        onInteractOutside={e => e.preventDefault()}
      >
        <SpectrumBand columns={BAND} className="shrink-0">
          <div className="relative z-[2] px-5 pb-8 pt-6 sm:px-8">
            <DialogTitle className="text-[24px] font-semibold leading-tight tracking-tight text-[#fff4ea] sm:text-[28px]">
              {t('disclaimer:title')}
            </DialogTitle>
            <DialogDescription className="mt-2 max-w-xl text-[15px] leading-relaxed text-[#fbeee3]/85">
              {t('disclaimer:readCarefully')}
            </DialogDescription>
          </div>
        </SpectrumBand>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 text-[15px] leading-relaxed text-foreground/80 sm:px-8">
          <DocCallout>{t('disclaimer:notMedicalAdvice')}</DocCallout>

          <DocSection
            level={3}
            icon={Stethoscope}
            title={t('disclaimer:medicalDisclaimer')}
          >
            <p>{t('disclaimer:medicalDisclaimerText')}</p>
            <DocPoints
              items={[
                t('disclaimer:notMedicalAdviceText'),
                t('disclaimer:notFdaApprovedText'),
                t('disclaimer:accuracyLimitationsText'),
                t('disclaimer:doNotSelfDiagnoseText'),
              ]}
            />
          </DocSection>

          <DocSection
            level={3}
            icon={Scale}
            title={t('disclaimer:legalDisclaimer')}
          >
            <DocPoints
              items={[
                t('disclaimer:noWarrantyText'),
                t('disclaimer:noLiabilityText'),
                t('disclaimer:noMedicalLiabilityText'),
                t('disclaimer:indemnificationText'),
                t('disclaimer:acceptance'),
              ]}
            />
          </DocSection>

          <DocSection
            level={3}
            icon={ShieldAlert}
            title={t('disclaimer:useAtOwnRisk')}
          >
            <p>{t('disclaimer:useAtOwnRiskText')}</p>
          </DocSection>
        </div>

        <div className="flex shrink-0 justify-end border-t border-border bg-card px-5 py-4 sm:px-8">
          <button
            type="button"
            onClick={handleAccept}
            className="w-full rounded-full bg-primary px-7 py-3 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto"
          >
            {t('disclaimer:understandAndAccept')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
