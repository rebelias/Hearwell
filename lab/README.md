# Lab pages

Standalone pages used while developing Tonal Masker. They are not part of the
site and are not deployed to hearwell.life; open them directly in a browser.

- `reach-test.html`: pitch matching and hearing thresholds around the pitch,
  used to check that Tonal Masker's tones are loud enough to be heard.
  Covered by `tests/e2e/reach-test.spec.ts` with virtual listeners.
- `modulation-lab.html`: sandbox for the modulation modes.
- `noise-check.html`: separates headphone or device noise from signal
  distortion.

The pages are in Turkish and load fonts from Google, which the site itself
no longer does.
