# Capturing a scraper fixture

Fixtures are saved HTML from a real chat page. They let the scraper tests catch a
site redesign without anyone needing an account on that site, and they turn a
"SideFlow stopped seeing my conversation" report into a permanent regression
test.

## The privacy rule

**Capture from a throwaway conversation containing content you invented.**

Fixtures are committed to a public repository and read by strangers. A fixture
containing real personal content cannot be accepted, and a PR carrying one will
be closed.

This is a procedure rather than automatic redaction on purpose: scrubbing text
would break the assertions that check exact message content, the short-message
handling, and consecutive-duplicate collapsing — the very behaviours most likely
to regress.

## The scripted conversation

Start a new chat on the site and send exactly this, so every fixture exercises
the same edge cases:

1. **You:** `Fixture message one. Reply with the word Yes.`
2. **You:** `Fixture message two. Reply with a short code block in Python.`
3. **You:** `Yes.`  ← a very short message, on purpose
4. **You:** `Fixture message four. Reply with two sentences.`
5. **You:** `Yes.`  ← the same short message again, on purpose

Steps 3 and 5 matter. Global text deduplication used to delete the second one
silently, taking a real message out of the model's context with no sign anything
had happened.

For an **edge-case** fixture, also include a non-English message and a message
containing a table or a list.

For a **negative** fixture, capture a logged-out page or a brand-new empty chat.
Those assert that the scrapers return nothing rather than scraping page chrome,
which is what catches an over-broad selector.

## Capturing

1. Open the conversation.
2. Open DevTools → Console.
3. Paste the entire contents of `apps/extension/scripts/capture-fixture.js` and
   press Enter.
4. An `.html` file downloads. Check the console line: it reports the size and
   the number of turns kept.

The script keeps every element, class name and `data-*` attribute in the
conversation subtree — those *are* what the scrapers match on — and strips
scripts, styles, SVG contents, inline styles and all asset URLs. That is what
takes a 1–3 MB DOM dump down to something a reviewer can actually diff.

## Adding it to the repo

Save it as:

```
apps/extension/tests/fixtures/<site>/<yyyy-mm-dd>-<slug>.html
```

for example `apps/extension/tests/fixtures/chatgpt/2026-07-29-canonical.html`.

Then run `npm test`. The suite will:

- pick the fixture up automatically — there is no list to register it in;
- fail if any single file exceeds **250 KB** or the whole directory exceeds
  **2 MB**;
- fail if a site has more than **3** fixtures.

Those limits are enforced by a test rather than stated as a rule here, because a
rule in a document does not stop a repository from growing a 40 MB fixture
directory.

Keep at most three per site:

| Slug            | What it captures                                        |
| --------------- | ------------------------------------------------------- |
| `canonical`     | A normal finished conversation. The everyday case.      |
| `streaming`     | Captured mid-response, while the assistant is still writing. |
| `edge`          | Code blocks, non-English text, repeated short replies.  |

Plus one `empty` fixture per site for the negative case.

Extra captures belong on the issue, not in the tree.

## When a fixture makes a test fail

That is the harness working. Two possibilities:

1. **The site changed and the scraper needs updating.** Fix the scraper; the
   fixture is the evidence.
2. **The scraper changed and the snapshot is stale.** Regenerate with
   `npx vitest run -u`, and make sure the snapshot diff appears in your PR —
   a reviewer should see what changed rather than have a regression blessed
   silently.

The invariant assertions (roles alternate, no `You said` prefix leaking into
content, no consecutive duplicates, `scrapeQuality === 'primary'`) do not have a
snapshot to regenerate. If one of those fails, something is genuinely wrong.
