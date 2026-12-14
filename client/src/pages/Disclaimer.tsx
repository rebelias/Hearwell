import { Ear, Scale, ShieldAlert, Stethoscope } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SEO from '@/components/SEO';
import PageHeader, { PageSheet } from '@/components/PageHeader';
import {
  DocCallout,
  DocItem,
  DocPoints,
  DocSection,
} from '@/components/DocBlocks';

/*
 * The full disclaimer. Same blocks as the first-visit window, so the two read
 * as one document; the legal text is unchanged.
 */
export default function Disclaimer() {
  const { t } = useTranslation(['disclaimer', 'common']);
  const list = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => t(`disclaimer:${prefix}${i + 1}`));

  return (
    <>
      <SEO pageName="disclaimer" path="/disclaimer" />
      <PageHeader
        title={t('disclaimer:title')}
        subtitle={t('disclaimer:readCarefully')}
        seed={5}
      />
      <PageSheet>
        <div className="space-y-7 text-[15px] leading-relaxed text-foreground/80 sm:text-[16px]">
          <DocCallout>{t('disclaimer:notMedicalAdvice')}</DocCallout>

          <DocSection
            icon={Stethoscope}
            title={t('disclaimer:medicalDisclaimer')}
          >
            <p>{t('disclaimer:medicalDisclaimerText')}</p>
            <DocItem title={t('disclaimer:notMedicalAdviceTitle')}>
              <p>{t('disclaimer:notMedicalAdviceText')}</p>
            </DocItem>
            <DocItem title={t('disclaimer:notFdaApproved')}>
              <p>{t('disclaimer:notFdaApprovedText')}</p>
            </DocItem>
            <DocItem title={t('disclaimer:consultHealthcare')}>
              <p>{t('disclaimer:consultHealthcareText')}</p>
              <DocPoints items={list('consultItem', 5)} />
            </DocItem>
            <DocItem title={t('disclaimer:accuracyLimitations')}>
              <p>{t('disclaimer:accuracyLimitationsText')}</p>
            </DocItem>
            <DocItem title={t('disclaimer:doNotSelfDiagnose')}>
              <p>{t('disclaimer:doNotSelfDiagnoseText')}</p>
            </DocItem>
          </DocSection>

          <DocSection icon={Scale} title={t('disclaimer:legalDisclaimer')}>
            <DocCallout icon={null}>{t('disclaimer:byUsing')}</DocCallout>
            <DocItem title={t('disclaimer:noWarranty')}>
              <p>{t('disclaimer:noWarrantyText')}</p>
            </DocItem>
            <DocItem title={t('disclaimer:noLiability')}>
              <p>{t('disclaimer:noLiabilityText')}</p>
            </DocItem>
            <DocItem title={t('disclaimer:noMedicalLiability')}>
              <p>{t('disclaimer:noMedicalLiabilityText')}</p>
              <DocPoints items={list('noMedicalLiabilityItem', 5)} />
            </DocItem>
            <DocItem title={t('disclaimer:userResponsibility')}>
              <p>{t('disclaimer:userResponsibilityText')}</p>
              <DocPoints items={list('userResponsibilityItem', 4)} />
            </DocItem>
            <DocItem title={t('disclaimer:indemnification')}>
              <p>{t('disclaimer:indemnificationText')}</p>
            </DocItem>
            <DocItem title={t('disclaimer:noGuarantees')}>
              <p>{t('disclaimer:noGuaranteesText')}</p>
            </DocItem>
          </DocSection>

          <DocSection icon={Ear} title={t('disclaimer:audioSafetyWarning')}>
            <p className="font-semibold text-foreground">
              {t('disclaimer:audioSafetyWarningText1')}
            </p>
            <p>{t('disclaimer:audioSafetyWarningText2')}</p>
          </DocSection>

          <DocSection icon={ShieldAlert} title={t('disclaimer:useAtOwnRisk')}>
            <p>{t('disclaimer:useAtOwnRiskText')}</p>
          </DocSection>

          <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 font-semibold text-foreground">
            {t('disclaimer:acceptance')}
          </p>
        </div>
      </PageSheet>
    </>
  );
}
