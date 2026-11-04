import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertTriangle,
  BookOpen,
  BookText,
  ChevronDown,
  ExternalLink,
  LifeBuoy,
  Link2,
  ListChecks,
  Sun,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SEO from '@/components/SEO';
import PageHeader, { PageSheet } from '@/components/PageHeader';

type TabId =
  | 'symptoms'
  | 'conditions'
  | 'helps'
  | 'daily'
  | 'glossary'
  | 'sources';
const TABS: { id: TabId; label: string; icon: typeof ListChecks }[] = [
  { id: 'symptoms', label: 'tabSymptoms', icon: ListChecks },
  { id: 'conditions', label: 'tabConditions', icon: BookOpen },
  { id: 'helps', label: 'tabHelps', icon: LifeBuoy },
  { id: 'daily', label: 'tabDaily', icon: Sun },
  { id: 'glossary', label: 'tabGlossary', icon: BookText },
  { id: 'sources', label: 'tabSources', icon: Link2 },
];

const CONDITIONS: { key: string; links: string[]; urgent?: boolean }[] = [
  {
    key: 'Tinnitus',
    links: [
      'https://www.nidcd.nih.gov/health/tinnitus',
      'https://www.entnet.org/quality-practice/quality-products/clinical-practice-guidelines/tinnitus/',
    ],
  },
  { key: 'Pulsatile', links: ['https://jnis.bmj.com/content/17/9/916'] },
  {
    key: 'Hyperacusis',
    links: ['https://www.ncbi.nlm.nih.gov/books/NBK557713/'],
  },
  { key: 'Menieres', links: [] },
  {
    key: 'Ssnhl',
    links: [
      'https://www.entnet.org/quality-practice/quality-products/clinical-practice-guidelines/sudden-hearing-loss-update/',
    ],
    urgent: true,
  },
  { key: 'Nihl', links: [] },
  { key: 'Presbycusis', links: [] },
  { key: 'Etd', links: [] },
  {
    key: 'Ototoxic',
    links: [
      'https://rnid.org.uk/information-and-support/hearing-loss/types-of-hearing-loss-and-deafness/ototoxic-drugs-and-hearing-loss/',
      'https://pmc.ncbi.nlm.nih.gov/articles/PMC7328195/',
    ],
  },
];

export default function Learn() {
  const { t } = useTranslation(['learn', 'common']);
  const [activeTab, setActiveTab] = useState<TabId>('symptoms');
  const [activeCondition, setActiveCondition] = useState(0);

  return (
    <>
      <SEO pageName="learn" path="/learn" />
      <PageHeader
        eyebrow={t('navigation:learn')}
        title={t('learn:title')}
        subtitle={t('learn:subtitle')}
        seed={2}
        wide
      />
      <PageSheet wide>
        {/* Bölüm menüsü: eskiden sekiz bölüm alt alta bir blog yazısı gibi
            akıyordu. Artık her seferinde tek bölüm. */}
        <nav
          aria-label={t('learn:title')}
          className="sticky top-14 z-10 -mx-5 -mt-7 mb-6 flex gap-1 overflow-x-auto rounded-t-2xl bg-[#331827] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-9 sm:-mt-9"
        >
          {TABS.map(tab => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#efb079] ${
                  active
                    ? 'bg-[#fff4ea] text-[#3a1c2a]'
                    : 'text-[#fbeee3]/75 hover:bg-white/[0.06] hover:text-white'
                }`}
                data-testid={`tab-${tab.id}`}
              >
                <tab.icon
                  className={`h-4 w-4 ${active ? 'text-[#c24a2f]' : 'text-[#efb079]'}`}
                  aria-hidden="true"
                />
                {t(`learn:${tab.label}`)}
              </button>
            );
          })}
        </nav>

        {/* Acil durum bilgisi her sekmede üstte durur; ayrıntısı açılır */}
        <details
          className="group mb-7 rounded-xl border border-destructive/40 bg-destructive/[0.07] px-4 py-3"
          data-testid="alert-urgent"
        >
          <summary className="flex cursor-pointer list-none items-center gap-2.5 text-[14.5px] font-semibold text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t('learn:urgentCare')}</span>
            <ChevronDown
              className="h-4 w-4 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-3 text-[14px] text-foreground">
            <ul className="list-disc list-inside space-y-1 text-sm">
              <li>
                <strong>{t('learn:urgentItem1')}</strong>
              </li>
              <li>
                <strong>{t('learn:urgentItem2')}</strong>
              </li>
              <li>
                <strong>{t('learn:urgentItem3')}</strong>
              </li>
              <li>
                <strong>{t('learn:urgentItem4')}</strong>
              </li>
            </ul>
            <p className="mt-2 text-xs">{t('learn:urgentNote')}</p>
          </div>
        </details>

        {activeTab === 'symptoms' && (
          <section>
            {/* Symptom Table */}
            <Card className="mb-6 sm:mb-8">
              <CardHeader>
                <CardTitle className="text-lg sm:text-xl">
                  {t('learn:symptomTable')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2 font-semibold">
                          {t('learn:symptom')}
                        </th>
                        <th className="text-left p-2 font-semibold">
                          {t('learn:commonCauses')}
                        </th>
                        <th className="text-left p-2 font-semibold">
                          {t('learn:firstSteps')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      <tr>
                        <td className="p-2 align-top">
                          <strong>{t('learn:symptom1')}</strong>
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:cause1')}
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:steps1')}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 align-top">
                          <strong>{t('learn:symptom2')}</strong>
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:cause2')}
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:steps2')}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 align-top">
                          <strong>{t('learn:symptom3')}</strong>
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:cause3')}
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:steps3')}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 align-top">
                          <strong>{t('learn:symptom4')}</strong>
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:cause4')}
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:steps4')}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 align-top">
                          <strong>{t('learn:symptom5')}</strong>
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:cause5')}
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:steps5')}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 align-top">
                          <strong>{t('learn:symptom6')}</strong>
                        </td>
                        <td className="p-2 align-top text-muted-foreground">
                          {t('learn:cause6')}
                        </td>
                        <td className="p-2 align-top text-destructive font-semibold">
                          {t('learn:steps6')}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </section>
        )}
        {activeTab === 'conditions' && (
          <section className="grid gap-6 md:grid-cols-[220px_1fr]">
            <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
              {CONDITIONS.map((c, i) => (
                <li key={c.key} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveCondition(i)}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[14px] transition-colors ${
                      i === activeCondition
                        ? 'bg-secondary font-semibold text-secondary-foreground'
                        : 'text-foreground hover:bg-muted'
                    }`}
                    data-testid={`condition-${c.key}`}
                  >
                    {c.urgent && (
                      <AlertTriangle
                        className="h-3.5 w-3.5 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                    )}
                    {t(`learn:condition${c.key}Title`)}
                  </button>
                </li>
              ))}
            </ul>
            <article className="min-w-0">
              <h2 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight">
                {CONDITIONS[activeCondition].urgent && (
                  <AlertTriangle
                    className="h-5 w-5 text-destructive"
                    aria-hidden="true"
                  />
                )}
                {t(`learn:condition${CONDITIONS[activeCondition].key}Title`)}
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-muted-foreground">
                {t(`learn:condition${CONDITIONS[activeCondition].key}Desc`)}
              </p>
              {CONDITIONS[activeCondition].links.length > 0 && (
                <div className="mt-5 space-y-2 border-t pt-4">
                  {CONDITIONS[activeCondition].links.map((url, idx) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-[14px] text-primary hover:underline"
                    >
                      <ExternalLink
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      {t(
                        `learn:condition${CONDITIONS[activeCondition].key}Link${idx + 1}`
                      )}
                    </a>
                  ))}
                </div>
              )}
            </article>
          </section>
        )}
        {activeTab === 'helps' && (
          <section>
            {/* What Actually Helps */}
            <Card className="mb-6 sm:mb-8">
              <CardHeader>
                <CardTitle className="text-lg sm:text-xl">
                  {t('learn:whatHelps')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div>
                  <h3 className="font-semibold mb-2">
                    {t('learn:whatHelpsTinnitusTitle')}
                  </h3>
                  <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                    <li>{t('learn:whatHelpsTinnitus1')}</li>
                    <li>{t('learn:whatHelpsTinnitus2')}</li>
                    <li>{t('learn:whatHelpsTinnitus3')}</li>
                    <li>{t('learn:whatHelpsTinnitus4')}</li>
                    <li>{t('learn:whatHelpsTinnitus5')}</li>
                  </ul>
                </div>

                <div>
                  <h3 className="font-semibold mb-2">
                    {t('learn:whatHelpsHyperacusisTitle')}
                  </h3>
                  <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                    <li>{t('learn:whatHelpsHyperacusis1')}</li>
                    <li>{t('learn:whatHelpsHyperacusis2')}</li>
                    <li>{t('learn:whatHelpsHyperacusis3')}</li>
                  </ul>
                </div>

                <div>
                  <h3 className="font-semibold mb-2">
                    {t('learn:whatHelpsPulsatileTitle')}
                  </h3>
                  <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                    <li>{t('learn:whatHelpsPulsatile1')}</li>
                    <li>{t('learn:whatHelpsPulsatile2')}</li>
                    <li>{t('learn:whatHelpsPulsatile3')}</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </section>
        )}
        {activeTab === 'daily' && (
          <section>
            {/* Practical Daily Tactics */}
            <Card className="mb-6 sm:mb-8">
              <CardHeader>
                <CardTitle className="text-lg sm:text-xl">
                  {t('learn:dailyTactics')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc list-inside space-y-2 text-sm text-muted-foreground">
                  <li>{t('learn:dailyTactics1')}</li>
                  <li>{t('learn:dailyTactics2')}</li>
                  <li>{t('learn:dailyTactics3')}</li>
                  <li>{t('learn:dailyTactics4')}</li>
                  <li>{t('learn:dailyTactics5')}</li>
                </ul>
              </CardContent>
            </Card>
          </section>
        )}
        {activeTab === 'glossary' && (
          <section>
            {/* Glossary */}
            <Card className="mb-6 sm:mb-8">
              <CardHeader>
                <CardTitle className="text-lg sm:text-xl">
                  {t('learn:glossary')}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>{t('learn:glossaryAudiogram')}</div>
                <div>{t('learn:glossaryCbt')}</div>
                <div>{t('learn:glossaryEtd')}</div>
                <div>{t('learn:glossaryHyperacusis')}</div>
                <div>{t('learn:glossaryNihl')}</div>
                <div>{t('learn:glossaryPulsatile')}</div>
                <div>{t('learn:glossarySsnhl')}</div>
              </CardContent>
            </Card>
          </section>
        )}
        {activeTab === 'sources' && (
          <section>
            {/* Quick Links */}
            <Card className="mb-6 sm:mb-8">
              <CardHeader>
                <CardTitle className="text-lg sm:text-xl">
                  {t('learn:quickLinks')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <a
                  href="https://www.nidcd.nih.gov/health/tinnitus"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                  data-testid="link-nidcd"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('learn:linkNidcd')}
                </a>
                <a
                  href="https://www.entnet.org/quality-practice/quality-products/clinical-practice-guidelines/tinnitus/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                  data-testid="link-aaohns"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('learn:linkAaohns')}
                </a>
                <a
                  href="https://www.nice.org.uk/guidance/ng98"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                  data-testid="link-nice"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('learn:linkNice')}
                </a>
                <a
                  href="https://www.entnet.org/quality-practice/quality-products/clinical-practice-guidelines/sudden-hearing-loss-update/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                  data-testid="link-sudden"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('learn:linkSudden')}
                </a>
                <a
                  href="https://www.ncbi.nlm.nih.gov/books/NBK557713/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                  data-testid="link-hyperacusis"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('learn:linkHyperacusis')}
                </a>
                <a
                  href="https://jnis.bmj.com/content/17/9/916"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                  data-testid="link-pulsatile"
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('learn:linkPulsatile')}
                </a>
              </CardContent>
            </Card>
          </section>
        )}

        <div className="mt-8 border-t pt-5">
          {/* Disclaimer */}
          <Alert className="bg-muted/50">
            <AlertDescription className="text-xs sm:text-sm">
              <strong>{t('learn:disclaimer')}</strong>
            </AlertDescription>
          </Alert>
        </div>
      </PageSheet>
    </>
  );
}
