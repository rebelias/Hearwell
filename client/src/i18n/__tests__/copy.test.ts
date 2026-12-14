import { describe, expect, it } from 'vitest';
import tonalMasker from '../locales/en/tonalMasker.json';
import notchedNoise from '../locales/en/notchedNoise.json';
import frequencyFinder from '../locales/en/frequencyFinder.json';
import noiseGenerator from '../locales/en/noiseGenerator.json';
import home from '../locales/en/home.json';
import tools from '../locales/en/tools.json';
import feedback from '../locales/en/feedback.json';
import seo from '../locales/en/seo.json';

/*
 * HearWell is not a medical device. The tool pages describe what each tool
 * plays, not what it cures, so words that promise a treatment stay out of
 * their text. (Warnings such as "see an audiologist about treatment options"
 * live in the audiometer and learn pages and are not checked here.)
 */
const pages = {
  tonalMasker,
  notchedNoise,
  frequencyFinder,
  noiseGenerator,
  home,
  tools,
  feedback,
  seo,
};

const PROMISE =
  /therap|neuromodulation|treatment guideline|research-backed|effectiveness|results may take|track your progress|\brelief\b|\bcures?\b|clinically|professional-grade|medical-grade/i;

describe('tool page copy', () => {
  for (const [name, strings] of Object.entries(pages)) {
    it(`${name} makes no treatment promise`, () => {
      const hits = Object.entries(flatten(strings)).filter(([, v]) =>
        PROMISE.test(v)
      );
      expect(hits).toEqual([]);
    });
  }
});

/*
 * No page calls HearWell or its sounds a therapy, in any language. Two
 * clinical terms on the Learn page keep the word because it is part of their
 * name: cognitive behavioral therapy (glossary) and chemotherapy (drugs that
 * can cause tinnitus).
 */
const THERAPY = /therap|terap|thérap|療法|疗法|声音治疗|ध्वनि चिकित्सा/i;
const CLINICAL_TERMS = ['learn.glossaryCbt', 'learn.conditionOtotoxicDesc'];
const locales = import.meta.glob('../locales/*/*.json', {
  eager: true,
  import: 'default',
});

describe('no therapy wording', () => {
  for (const [file, strings] of Object.entries(locales)) {
    const [, lang, ns] = file.match(/locales\/(\w+)\/(\w+)\.json$/) ?? [];
    it(`${lang}/${ns}`, () => {
      const hits = Object.entries(flatten(strings, ns)).filter(
        ([k, v]) => !CLINICAL_TERMS.includes(k) && THERAPY.test(v)
      );
      expect(hits).toEqual([]);
    });
  }
});

function flatten(obj: unknown, prefix = ''): Record<string, string> {
  if (typeof obj === 'string') return { [prefix]: obj };
  if (!obj || typeof obj !== 'object') return {};
  return Object.entries(obj).reduce<Record<string, string>>(
    (acc, [k, v]) => ({ ...acc, ...flatten(v, prefix ? `${prefix}.${k}` : k) }),
    {}
  );
}
