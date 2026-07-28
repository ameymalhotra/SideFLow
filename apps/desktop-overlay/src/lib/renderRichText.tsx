import { Check, Copy } from 'lucide-react';
import { memo, type ReactNode, useCallback, useMemo, useState } from 'react';

/** Fenced code block with a hover copy button. */
function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  }, [code]);

  return (
    <div className="group relative my-2">
      <button
        type="button"
        data-no-window-drag
        aria-label="Copy code"
        title={copied ? 'Copied' : 'Copy'}
        onClick={copy}
        className="ring-focus-soft absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-md border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-1)]/80 text-[color:var(--sf-muted)] opacity-0 backdrop-blur-sm transition-opacity duration-150 hover:text-[color:var(--sf-text-2)] focus-visible:opacity-100 group-hover:opacity-100"
      >
        {copied ? <Check size={12} strokeWidth={2.5} /> : <Copy size={12} strokeWidth={2.25} />}
      </button>
      <pre className="overflow-x-auto rounded-xl border border-[color:var(--sf-border-soft)] bg-white/10 px-4 py-3 text-body leading-[1.6] text-[color:var(--sf-text-2)]">
        <code className="font-mono whitespace-pre">{code}</code>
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
      const code = part.slice(3, -3).replace(/^[a-z]+\n/i, '');
      // biome-ignore lint/suspicious/noArrayIndexKey: positional split, see above
      return <CodeBlock key={i} code={code} />;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          // biome-ignore lint/suspicious/noArrayIndexKey: positional split, see above
          key={i}
          className="rounded-md border border-[color:var(--sf-border-soft)] bg-white/10 px-1.5 py-0.5 font-mono text-body text-[color:var(--sf-text-2)]"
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
