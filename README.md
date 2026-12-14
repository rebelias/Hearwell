# HearWell

**Free, open-source sound tools for tinnitus and hearing that run in your browser.**
No account, no ads, no cookies. Not a medical device.

[hearwell.life](https://hearwell.life) · [Product Hunt](https://www.producthunt.com/products/hearwell-free-hearing-health-tools) · MIT license

![HearWell home page: a band of light columns, one per frequency, behind the HearWell name](docs/screenshots/home.png)

## Why it exists

I have lived with chronic tinnitus for about 8 years. The tools that help you understand it, such as finding its pitch, checking your hearing or playing sound around it, are often paid apps, ask for an account, or exist in one language.

HearWell puts them in one place, free, in the browser and in 9 languages. Everything runs on your device.

## The tools

**[Frequency Finder](https://hearwell.life/frequency-finder)**
Find the pitch of your tinnitus by ear, from 50 to 20,000 Hz, with 6 waveforms and fine-tune steps. Save it once and the other tools use it.

**[Audiometer](https://hearwell.life/audiometer)**
A guided hearing check at 8 frequencies (250 to 10,000 Hz), one tone and one question at a time, for each ear. Shows the result as an audiogram chart and downloads it as CSV. Levels are relative to your own headphones and device, not calibrated dB HL, so this is not a clinical audiogram.

**[Tonal Masker](https://hearwell.life/tonal-masker)**
Plays sound around your tinnitus pitch in 4 ways: a pulsing tone (AM), a gliding pitch (FM), both together, or coordinated reset (4 short tones around your pitch in random order). Coordinated reset has rest periods and an optional hearing ceiling that keeps every tone below the highest pitch you can hear. You can add white or pink noise, or the sound of cicadas, birds, ocean or rain.

**[Noise Generator](https://hearwell.life/noise-generator)**
White, pink, brown, violet, blue and grey noise with an 8-band equalizer and a 30-second WAV download.

**[Notched Noise](https://hearwell.life/notched-noise)**
Noise with a band around your saved pitch removed, 0.25 to 2 octaves wide, with a 10-band equalizer, a left, both or right ear choice and a WAV download.

**[Learn](https://hearwell.life/learn)**
Symptoms and what they can mean, when to seek urgent care, common conditions, daily tactics and a glossary, with links to clinical sources.

![Tonal Masker in coordinated reset mode: the four tones around 6000 Hz are lit in the band above the controls](docs/screenshots/tonal-masker.png)

Any tool can be opened at a pitch from a link, for example
`https://hearwell.life/tonal-masker?freq=6000&modType=cr&crSpread=25`.
[llms.txt](https://hearwell.life/llms.txt) lists every parameter.

Use headphones at a quiet, comfortable volume.

## Privacy

- **Nothing to sign up for.** There is no account and no backend; the site is static files.
- **No third-party requests when you visit.** Fonts are served from hearwell.life itself. There is no analytics, no ads and no tracking script. The page's Content Security Policy allows only the site itself, plus [Formspree](https://formspree.io) for the feedback form.
- **No cookies.**
- **Your settings stay in your browser.** HearWell keeps these in localStorage: your saved pitch, volume and ear choices, notch width, hearing ceiling, calibration, theme, language and whether you accepted the disclaimer. Clearing your site data removes them.
- **Audiometer results are not stored.** Download the CSV if you want to keep them.
- **The feedback form** sends only the text you write, through Formspree. It does not ask for your name or email address.

The site is hosted on Cloudflare Pages, which, like any web host, handles the requests your browser makes.

## Not a medical device

HearWell is for information and self-exploration. It does not diagnose or treat anything and does not replace a hearing test by an audiologist.

See a doctor first, not HearWell, if you have sudden hearing loss in one ear, tinnitus that beats in time with your heart, ear pain or discharge, dizziness, or new neurological symptoms. These warning signs are listed on the [Learn page](https://hearwell.life/learn).

Read the full [medical and legal disclaimer](https://hearwell.life/disclaimer).

## Languages

English, Turkish, German, Spanish, French, Portuguese, Chinese, Japanese and Hindi.
A language can be opened directly with `?lang=`, for example `https://hearwell.life/learn?lang=tr`.

## Run it locally

Use Node 20 and npm 10. CI and Cloudflare Pages run `npm ci` with npm 10, which rejects a `package-lock.json` written by npm 11.

```bash
git clone https://github.com/rebelias/Hearwell.git
cd Hearwell
npm install
npm run dev        # http://localhost:5000
```

```bash
npm run build      # Vite build, then every page is prerendered to static HTML
npm start          # serve the build
```

The build prerenders each route so that search engines and AI agents that do not run JavaScript see real content, and it fails if a page loses its heading, title or text.

## Tests

```bash
npm run lint
npm run type-check
npm test                 # unit tests (Vitest)
npm run test:e2e         # browser tests (Playwright; run `npx playwright install` first)
```

The browser tests read the audio graph itself, not just the screen: they check the frequency, ear, level, coordinated reset timing and the measured response of the notch. Other tests check the prerendered pages, a 360 px phone layout in Turkish and German, and that no page loads anything from a third party.

## Built with

React 18, TypeScript, Vite, Tailwind CSS, Radix UI, wouter, react-i18next and the Web Audio API. Hosted on Cloudflare Pages.

## Contributing

Bug reports, fixes and translations are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), then open an [issue](https://github.com/rebelias/Hearwell/issues) or a pull request. Security reports: [SECURITY.md](.github/SECURITY.md).

You can also leave anonymous feedback at [hearwell.life/feedback](https://hearwell.life/feedback).

## License

[MIT](LICENSE). Made by someone who lives with tinnitus, for everyone who does.
