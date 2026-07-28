import { motion } from 'framer-motion';
import { Check, Copy, RefreshCw, RotateCcw } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import type { ChatMessage } from '../../hooks/useAssistantStream';
import { easeOutContent } from '../../lib/motion';
import { RichTextContent } from '../../lib/renderRichText';

const messageVariants = {
  initial: { opacity: 0, scale: 0.9 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.98 },
};

const userBubbleClass =
  'rounded-[var(--sf-radius-bubble)] border border-white/15 bg-[image:var(--sf-accent-gradient)] px-4 py-2.5 text-body leading-relaxed text-white shadow-[var(--sf-shadow-soft)] [overflow-wrap:anywhere]';
const aiBubbleClass =
  'rounded-[var(--sf-radius-bubble)] border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] px-4 py-2.5 text-body leading-relaxed text-[color:var(--sf-text)] [overflow-wrap:anywhere]';
const iconBtnClass =
  'ring-focus-soft grid h-5 w-5 place-items-center rounded-md border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] text-[color:var(--sf-muted)] transition-all duration-200 ease-out hover:border-white/25 hover:bg-white/10 hover:text-[color:var(--sf-text-2)] active:scale-[0.92]';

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
      transition={easeOutContent}
      className={isUser ? 'flex justify-end' : 'flex justify-start'}
    >
      <div className="max-w-[78%]">
        <div className={isUser ? userBubbleClass : aiBubbleClass}>
          <RichTextContent content={message.content} />
          {message.streaming ? <span className="sf-caret" aria-hidden /> : null}
        </div>
        <div
          className={
            isUser
              ? 'mt-1 flex justify-end text-micro text-[color:var(--sf-muted)]'
              : 'mt-1 flex items-center gap-2 text-micro text-[color:var(--sf-muted)]'
          }
        >
          <span>{message.time}</span>
          {!isUser && showActions ? (
            <div className="flex items-center gap-1" data-no-window-drag>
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
        </div>
      </div>
    </motion.div>
  );
});
