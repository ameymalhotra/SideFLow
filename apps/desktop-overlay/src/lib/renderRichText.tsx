import { Check, Copy } from 'lucide-react';
import { memo, type ReactNode, useCallback, useMemo, useState } from 'react';

/**
 * Fenced code block. Per the reference: a card at the field radius with its own
 * 24px header carrying the language and the copy action, and the code itself on
 * the deepest surface so it reads as recessed into the panel.
 */
function CodeBlock({ code, lang }: { code: string; lang: string | null }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  }, [code]);

  return (
    <div className="my-pair overflow-hidden rounded-field border border-border bg-surface-0">
      <div className="flex h-xs items-center justify-between border-b border-border-subtle bg-surface-2 px-pair">
        <span className="font-mono text-mono-sm text-text-muted">{lang ?? 'code'}</span>
        <button
          type="button"
          data-no-window-drag
          aria-label="Copy code"
          title={copied ? 'Copied' : 'Copy'}
          onClick={copy}
          className="flex items-center gap-hair font-mono text-mono-sm text-text-muted outline-none transition-colors duration-tint ease-linear hover:text-text-primary focus-visible:text-text-primary"
        >
          {copied ? <Check size={10} strokeWidth={2.5} /> : <Copy size={10} strokeWidth={2.25} />}
          {copied ? 'copied' : 'copy'}
        </button>
      </div>
      <pre className="scrollbar-hide overflow-x-auto p-pair">
        <code className="whitespace-pre font-mono text-mono text-text-secondary">{code}</code>
      </pre>
    </div>
  );
}

/**
 * Renders assistant/user text with preserved newlines and light markdown (fenced + inline code).
 *
 * Index keys are correct here: `parts` is a pure positional split of `content`,
 * so a segment has no identity beyond its offset, and any change to `content`
 * re-derives the whole list rather than reordering it.
 */
export function renderRichText(content: string): ReactNode {
  const parts = content.split(/(```[\s\S]*?```|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('```') && part.endsWith('```')) {
      const body = part.slice(3, -3);
      const langMatch = body.match(/^([a-z0-9+#-]+)\n/i);
      const code = langMatch ? body.slice(langMatch[0].length) : body;
      // biome-ignore lint/suspicious/noArrayIndexKey: positional split, see above
      return <CodeBlock key={i} code={code} lang={langMatch ? langMatch[1] : null} />;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          // biome-ignore lint/suspicious/noArrayIndexKey: positional split, see above
          key={i}
          className="rounded-dot bg-surface-3 px-hair py-[1px] font-mono text-mono text-text-primary"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: positional split, see above
      <span key={i} className="whitespace-pre-wrap">
        {part}
      </span>
    );
  });
}

export const RichTextContent = memo(function RichTextContent({ content }: { content: string }) {
  const node = useMemo(() => renderRichText(content), [content]);
  return <>{node}</>;
});
