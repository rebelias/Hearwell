import { renderToString } from 'react-dom/server';
import { Router } from 'wouter';
import { HelmetProvider, type HelmetServerState } from 'react-helmet-async';
import App from './App';
import i18n from './i18n/config';

/*
 * Build-time prerendering. Each route is drawn once in Node and written as
 * static HTML, so crawlers and AI agents that do not run JavaScript still
 * read the page's heading and main text. In the browser the app starts as
 * before and replaces this markup on its first render.
 *
 * English is the prerendered language: it is the fallback language and the
 * one most agents read. Visitors in other languages never see it flash; a
 * small script in index.html keeps it hidden until the app has rendered.
 */
// The prerender runs with a simulated browser window (components read
// window and localStorage while rendering). Helmet would see that window and
// apply tags to it instead of returning them; tell it this is a server.
(HelmetProvider as unknown as { canUseDOM: boolean }).canUseDOM = false;

export async function render(url: string) {
  await i18n.changeLanguage('en');
  const helmetContext: { helmet?: HelmetServerState } = {};
  const html = renderToString(
    <Router ssrPath={url}>
      <App prerender helmetContext={helmetContext} />
    </Router>
  );
  const h = helmetContext.helmet;
  const head = h
    ? [h.title.toString(), h.meta.toString(), h.link.toString()].join('\n    ')
    : '';
  return { html, head };
}
