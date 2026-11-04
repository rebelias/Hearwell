import { useTranslation } from 'react-i18next';
import { Github } from 'lucide-react';
import SEO from '@/components/SEO';
import PageHeader, { PageSheet } from '@/components/PageHeader';

export default function About() {
  const { t } = useTranslation(['about', 'common']);

  return (
    <>
      <SEO pageName="about" path="/about" />
      <PageHeader
        eyebrow={t('navigation:about')}
        title={t('about:title')}
        subtitle={t('about:description')}
        seed={4}
      />
      <PageSheet>
        <div className="space-y-4 text-[16px] leading-relaxed text-foreground">
          {t('about:intro')
            .split('\n\n')
            .map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
        </div>

        {/* Açık kaynak: araç sayfalarındaki konsolun küçük bir parçası */}
        <div className="mt-8 flex flex-col gap-4 rounded-xl bg-[#331827] p-5 text-[#fbeee3] sm:flex-row sm:items-center">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#efb079]/[0.14] text-[#efb079]">
            <Github className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-semibold text-[#fff4ea]">
              {t('about:openSource')}
            </h2>
            <p className="mt-1 text-[14px] text-[#fbeee3]/70">
              {t('about:openSourceDesc')}
            </p>
          </div>
          <a
            href="https://github.com/rebelias/Hearwell"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-[#fbeee3]/25 px-5 text-[14px] font-semibold text-[#fff4ea] hover:border-[#efb079] hover:text-[#efb079]"
          >
            <Github className="h-4 w-4" aria-hidden="true" />
            {t('about:viewOnGitHub')}
          </a>
        </div>
      </PageSheet>
    </>
  );
}
