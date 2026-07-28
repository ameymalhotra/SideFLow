<!--
Thanks for contributing. Keep this short — a couple of sentences per section is
plenty. Delete anything that doesn't apply.
-->

## What and why

<!-- What changes, and what problem it solves. Link the issue if there is one. -->

Closes #

## User-facing impact

<!--
What does someone using SideFlow notice? "None — internal refactor" is a fine
answer. If behavior changes, say what it was and what it becomes.
-->

## How it was tested

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] Ran the app and exercised the change by hand

Tested on: <!-- macOS / Windows / Linux, and browser if relevant -->

## Checklist

- [ ] Scoped to one concern
- [ ] If an IPC channel was added: handler in `main.js`, wrapper in `preload.js`,
      and type in `global.d.ts` all updated
- [ ] If a preference was added: whitelisted in **both** `normalizeState` and
      `setPreferences`
- [ ] If a supported site was added: `wxt.config.ts`, `content.ts`, `sites.ts`,
      and `electron/constants.js` all updated
- [ ] If a scraper changed: a fixture is included, captured from a **throwaway
      conversation** with no real personal content
- [ ] If the install or run flow changed: `README.md` and `docs/manual-qa.md`
      updated
- [ ] `CHANGELOG.md` updated under `[Unreleased]`
