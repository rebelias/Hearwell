import { Link } from 'wouter';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet-async';
import PageHeader, { PageSheet } from '@/components/PageHeader';

export default function NotFound() {
  const { t } = useTranslation(['notFound', 'navigation']);
  return (
    <>
      <Helmet>
        <title>{`${t('notFound:title')} | HearWell`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <PageHeader eyebrow="404" title={t('notFound:title')} seed={6} />
      <PageSheet>
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground hover:bg-primary/90"
        >
          {t('navigation:home')}
        </Link>
      </PageSheet>
    </>
  );
}
