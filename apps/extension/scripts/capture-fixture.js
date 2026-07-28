/**
 * SideFlow scraper fixture capture.
 *
 * Paste this whole file into the DevTools console on an open ChatGPT, Claude or
 * Gemini conversation and press Enter. It downloads an .html file to attach to
 * a scraper-broken issue or drop into apps/extension/tests/fixtures/<site>/.
 *
 * A Node script cannot do this: these pages require a logged-in session.
 *
 * IMPORTANT — capture from a THROWAWAY conversation containing made-up content.
 * A fixture is committed to a public repository and read by anyone. See
 * tests/fixtures/CAPTURE.md for the scripted conversation to use.
 *
 * What it keeps: every element, class name and data-* attribute in the
 * conversation subtree — those *are* the scraper's contract.
 * What it strips: scripts, styles, SVG innards, inline style attributes, and
 * the value of every src/href/srcset. That is what takes a 1-3 MB DOM dump down
 * to something reviewable in a diff.
 */
(() => {
  const MAX_TURNS = 8;

  const ROOTS = {
    'chatgpt.com': 'main',
    'chat.openai.com': 'main',
    'claude.ai': 'main',
    'gemini.google.com': '[class*="conversation"], main',
  };

  const site = Object.keys(ROOTS).find((host) => location.hostname.endsWith(host));
  if (!site) {
    console.error('[SideFlow] Not a supported chat site. Open ChatGPT, Claude or Gemini.');
    return;
  }

  const root = document.querySelector(ROOTS[site]) ?? document.body;
  const clone = /** @type {Element} */ (root.cloneNode(true));

  // Drop anything that is bulk rather than structure.
  for (const el of clone.querySelectorAll('script, style, link, noscript, iframe, canvas, video')) {
    el.remove();
  }
  for (const svg of clone.querySelectorAll('svg')) {
    svg.replaceChildren();
  }

  let strippedAttrs = 0;
  for (const el of clone.querySelectorAll('*')) {
    for (const name of ['style', 'src', 'srcset', 'href', 'poster', 'background']) {
      if (el.hasAttribute(name)) {
        el.setAttribute(name, '');
        strippedAttrs++;
      }
    }
  }

  // Keep the tail of the conversation; the head is rarely what breaks.
  const turnSelector =
    '[data-message-author-role], [data-testid^="conversation-turn"], [data-is-human-message], [class*="model-response"], .query-content';
  const turns = [...clone.querySelectorAll(turnSelector)];
  let removedTurns = 0;
  if (turns.length > MAX_TURNS) {
    for (const turn of turns.slice(0, turns.length - MAX_TURNS)) {
      turn.remove();
      removedTurns++;
    }
  }

  const siteId =
    site.includes('openai') || site.includes('chatgpt')
      ? 'chatgpt'
      : site.includes('claude')
        ? 'claude'
        : 'gemini';

  const header = [
    '<!--',
    '  SideFlow scraper fixture.',
    `  site: ${siteId}`,
    `  url shape: ${location.origin}/<path>`,
    '  Captured with scripts/capture-fixture.js. Scripts, styles and asset URLs',
    '  removed; class names and data-* attributes preserved deliberately.',
    '  Must contain no real personal content — see tests/fixtures/CAPTURE.md.',
    '-->',
  ].join('\n');

  const html = `${header}\n<div id="fixture-root">\n${clone.innerHTML}\n</div>\n`;
  const sizeKb = Math.round(new Blob([html]).size / 1024);

  const blob = new Blob([html], { type: 'text/html' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${siteId}-fixture.html`;
  a.click();
  URL.revokeObjectURL(a.href);

  console.log(
    `[SideFlow] Captured ${siteId} fixture: ${sizeKb} KB, ${turns.length - removedTurns} turns ` +
      `(${removedTurns} older removed, ${strippedAttrs} asset attributes blanked).`,
  );
  if (sizeKb > 250) {
    console.warn(
      `[SideFlow] ${sizeKb} KB exceeds the 250 KB budget. Capture a shorter conversation.`,
    );
  }
})();
