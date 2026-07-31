import { motion } from 'framer-motion';
import { Check, Copy, RefreshCw, RotateCcw } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import type { ChatMessage } from '../../hooks/useAssistantStream';
import { useMotion } from '../../lib/motion';
import { RichTextContent } from '../../lib/renderRichText';
import { cn } from '../ui';

/**
 * The question the user asked. A bubble, because it is a quotation of them:
 * surface-3 with a hairline, and the reference's asymmetric corner — the tail
 * corner tightens to the 2px dot radius so the bubble points at its own column.
 */
const userBubbleClass = cn(
  'max-w-[280px] rounded-card rounded-br-[2px] border border-border-strong bg-surface-3',
  'px-[10px] py-pair text-body text-text-primary [overflow-wrap:anywhere]',
);

/**
 * The answer is not a bubble. In the reference the assistant's prose sits
 * directly on the panel — it is the content of the surface, not a message in a
 * transcript, and boxing it would make a 380px panel feel like a chat log.
 */
const assistantClass = 'text-body text-text-primary [overflow-wrap:anywhere]';

const iconBtnClass = cn(
  'grid h-[20px] w-[20px] place-items-center rounded-dot border border-transparent',
  'text-text-muted outline-none transition-colors duration-tint ease-linear',
  'hover:bg-surface-3 hover:text-text-primary focus-visible:border-accent',
);

interface MessageBubbleProps {
  message: ChatMessage;
  showRegenerate: boolean;
  showRetry: boolean;
  onRegenerate: () => void;
  onRetry: () => void;
}

export const MessageBubble = memo(function MessageBubble({
  message,
  showRegenerate,
  showRetry,
  onRegenerate,
  onRetry,
}: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const [copied, setCopied] = useState(false);
  const { messageVariants } = useMotion();

  const copy = useCallback(() => {
    if (!message.content) return;
    void navigator.clipboard?.writeText(message.content).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  }, [message.content]);

  const canCopy = !isUser && !message.streaming && Boolean(message.content);
  const showActions = canCopy || showRetry || showRegenerate;

  return (
    <motion.div
      data-message-bubble
      variants={messageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={isUser ? 'flex justify-end' : 'flex flex-col gap-pair'}
    >
      {isUser ? (
        <div className={userBubbleClass}>
          <RichTextContent content={message.content} />
        </div>
      ) : (
        <>
          <div className={assistantClass}>
            <RichTextContent content={message.content} />
            {message.streaming ? <span className="sf-caret" aria-hidden /> : null}
          </div>
          {showActions ? (
            <div
              className="flex items-center gap-pair border-t border-border-subtle pt-hug"
              data-no-window-drag
            >
              <span className="flex-1 font-mono text-mono-sm text-text-muted">{message.time}</span>
              {canCopy ? (
                <button
                  type="button"
                  className={iconBtnClass}
                  aria-label="Copy message"
                  title={copied ? 'Copied' : 'Copy'}
                  onClick={copy}
                >
                  {copied ? (
                    <Check size={11} strokeWidth={2.5} />
                  ) : (
                    <Copy size={11} strokeWidth={2.25} />
                  )}
                </button>
              ) : null}
              {showRetry ? (
                <button
                  type="button"
                  className={iconBtnClass}
                  aria-label="Retry"
                  title="Retry"
                  onClick={onRetry}
                >
                  <RefreshCw size={11} strokeWidth={2.25} />
                </button>
              ) : null}
              {showRegenerate ? (
                <button
                  type="button"
                  className={iconBtnClass}
                  aria-label="Regenerate response"
                  title="Regenerate"
                  onClick={onRegenerate}
                >
                  <RotateCcw size={11} strokeWidth={2.25} />
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </motion.div>
  );
});
