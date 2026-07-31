import { Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { formatTimestamp } from '../../../lib/format';
import { RichTextContent } from '../../../lib/renderRichText';
import { cn, Row } from '../../ui';
import { countBySite, filterBySite, type SiteFilter, SiteFilterTabs } from '../SiteFilterTabs';

type SelectedDetail = { kind: 'synced' | 'sideflow'; id: string | null };

interface Props {
  desktopState: DesktopState;
  setDesktopState: (state: DesktopState) => void;
  reportError: (label: string, err: unknown) => void;
  chatMode: 'synced' | 'sideflow';
  setChatMode: (mode: 'synced' | 'sideflow') => void;
  siteFilter: SiteFilter;
  setSiteFilter: (filter: SiteFilter) => void;
  selectedDetail: SelectedDetail;
  setSelectedDetail: (detail: SelectedDetail) => void;
}

/** The user's question, as a bubble. Matches the overlay exactly. */
const userBubble = cn(
  'max-w-[78%] rounded-card rounded-br-[2px] border border-border-strong bg-surface-3',
  'px-[10px] py-pair text-body text-text-primary [overflow-wrap:anywhere]',
);

export function ChatsTab({
  desktopState,
  setDesktopState,
  reportError,
  chatMode,
  setChatMode,
  siteFilter,
  setSiteFilter,
  selectedDetail,
  setSelectedDetail,
}: Props) {
  const visibleConversations = useMemo(
    () => filterBySite(desktopState.conversations, (c) => c.site, siteFilter),
    [desktopState.conversations, siteFilter],
  );

  const visibleSideflowChats = useMemo(
    () => filterBySite(desktopState.sideflowChats, (c) => c.sourceSite, siteFilter),
    [desktopState.sideflowChats, siteFilter],
  );

  const siteCounts = useMemo(
    () =>
      countBySite(
        chatMode === 'synced'
          ? desktopState.conversations.map((c) => c.site)
          : desktopState.sideflowChats.map((c) => c.sourceSite),
      ),
    [chatMode, desktopState.conversations, desktopState.sideflowChats],
  );

  const activeConversation =
    desktopState.conversations.find((item) => item.id === desktopState.activeConversationId) ??
    desktopState.conversations[0] ??
    null;

  // Falls back within the visible list, so the detail pane never shows a chat
  // the site filter has hidden.
  const activeSideflowChat =
    visibleSideflowChats.find((item) => item.id === selectedDetail.id) ??
    visibleSideflowChats[0] ??
    null;

  return (
    <div className="grid h-full min-h-0 grid-cols-[340px_minmax(0,1fr)] gap-block">
      {/* ---- List ------------------------------------------------- */}
      <section className="flex min-h-0 flex-col overflow-hidden rounded-card border border-border bg-surface-2">
        <div className="flex shrink-0 flex-col gap-pair border-b border-border p-group">
          <div className="flex gap-hair rounded-control border border-border bg-surface-1 p-[2px]">
            {(['synced', 'sideflow'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={cn(
                  'flex-1 rounded-dot px-pair py-hug text-label outline-none',
                  'transition-colors duration-tint ease-linear',
                  chatMode === mode
                    ? 'bg-surface-3 font-[560] text-text-primary'
                    : 'text-text-secondary hover:text-text-primary',
                )}
                onClick={() => setChatMode(mode)}
              >
                {mode === 'synced' ? 'Synced chats' : 'With SideFlow'}
              </button>
            ))}
          </div>
          <SiteFilterTabs value={siteFilter} counts={siteCounts} onChange={setSiteFilter} />
        </div>

        <div className="sf-scrollbar min-h-0 flex-1 overflow-y-auto">
          {chatMode === 'synced' ? (
            visibleConversations.length === 0 ? (
              <EmptyList>
                {siteFilter === 'all'
                  ? 'No synced chats yet. Keep the desktop app open, then browse with the extension enabled.'
                  : `No synced chats from ${siteFilter} yet.`}
              </EmptyList>
            ) : (
              visibleConversations.map((conversation, i) => (
                <Row
                  key={conversation.id}
                  selected={
                    selectedDetail.kind === 'synced' && conversation.id === selectedDetail.id
                  }
                  divided={i < visibleConversations.length - 1}
                  className="h-auto cursor-pointer flex-col items-stretch gap-hair py-pair"
                  onClick={async () => {
                    try {
                      const nextState = await window.electronAPI?.setActiveConversation?.(
                        conversation.id,
                      );
                      if (nextState) setDesktopState(nextState);
                      setSelectedDetail({ kind: 'synced', id: conversation.id });
                    } catch (e) {
                      reportError('Could not select conversation', e);
                    }
                  }}
                >
                  <div className="flex items-center justify-between gap-pair">
                    <span className="text-label font-[560] text-text-primary">
                      {conversation.site.toUpperCase()}
                    </span>
                    <span className="font-mono text-mono-sm text-text-muted">
                      {formatTimestamp(conversation.updatedAt)}
                    </span>
                  </div>
                  <span className="line-clamp-2 text-label leading-[18px] text-text-secondary">
                    {conversation.lastMessagePreview}
                  </span>
                  <span className="font-mono text-mono-sm text-text-muted">
                    {conversation.messageCount} messages
                  </span>
                </Row>
              ))
            )
          ) : visibleSideflowChats.length === 0 ? (
            <EmptyList>
              {siteFilter === 'all'
                ? 'No SideFlow chats yet. Ask something from the orb and it will appear here linked to its synced source chat.'
                : `No SideFlow chats from ${siteFilter} yet.`}
            </EmptyList>
          ) : (
            visibleSideflowChats.map((chat, i) => (
              <Row
                key={chat.id}
                selected={selectedDetail.kind === 'sideflow' && chat.id === selectedDetail.id}
                divided={i < visibleSideflowChats.length - 1}
                className="h-auto cursor-pointer flex-col items-stretch gap-hair py-pair"
                onClick={() => setSelectedDetail({ kind: 'sideflow', id: chat.id })}
              >
                <span className="truncate text-label font-[560] text-text-primary">
                  {chat.title}
                </span>
                <span className="font-mono text-mono-sm text-text-muted">
                  Based on {chat.sourceLabel}
                </span>
                <span className="line-clamp-2 whitespace-pre-wrap break-words text-label leading-[18px] text-text-secondary">
                  {chat.lastMessagePreview}
                </span>
              </Row>
            ))
          )}
        </div>
      </section>

      {/* ---- Detail ----------------------------------------------- */}
      <section className="flex min-h-0 flex-col overflow-hidden rounded-card border border-border bg-surface-2">
        {chatMode === 'sideflow' && activeSideflowChat ? (
          <>
            <header className="flex shrink-0 flex-col gap-hair border-b border-border p-group">
              <span className="font-mono text-caps uppercase text-text-muted">SideFlow chat</span>
              <span className="text-heading text-text-primary">{activeSideflowChat.title}</span>
              <span className="text-label text-text-secondary">
                Based on {activeSideflowChat.sourceLabel} ·{' '}
                {formatTimestamp(activeSideflowChat.updatedAt)}
              </span>
            </header>
            <Transcript messages={activeSideflowChat.messages} />
          </>
        ) : (
          <>
            <header className="flex shrink-0 items-start justify-between gap-group border-b border-border p-group">
              <div className="flex min-w-0 flex-col gap-hair">
                <span className="font-mono text-caps uppercase text-text-muted">
                  Synced conversation
                </span>
                <span className="text-heading text-text-primary">
                  {activeConversation
                    ? activeConversation.site.toUpperCase()
                    : 'No conversation selected'}
                </span>
                <span className="truncate text-label text-text-secondary">
                  {activeConversation?.url ||
                    'Select a captured conversation to inspect its source.'}
                </span>
              </div>
              {activeConversation ? (
                <button
                  type="button"
                  title="Delete synced chat"
                  aria-label="Delete synced chat"
                  className={cn(
                    'grid h-md w-md shrink-0 place-items-center rounded-control border border-border',
                    'bg-surface-3 text-text-muted outline-none transition-colors duration-tint ease-linear',
                    'hover:border-danger hover:text-danger focus-visible:border-accent',
                  )}
                  onClick={async () => {
                    const confirmed = window.confirm(
                      "Are you sure you want to delete it? This action can't be undone.",
                    );
                    if (!confirmed) return;
                    try {
                      const nextState = await window.electronAPI?.deleteConversation?.(
                        activeConversation.id,
                      );
                      if (nextState) {
                        setDesktopState(nextState);
                        setSelectedDetail({
                          kind: 'synced',
                          id: nextState.conversations[0]?.id ?? null,
                        });
                      }
                    } catch (e) {
                      reportError('Delete conversation failed', e);
                    }
                  }}
                >
                  <Trash2 size={13} strokeWidth={2.25} />
                </button>
              ) : null}
            </header>
            {activeConversation ? (
              <Transcript messages={activeConversation.messages} />
            ) : (
              <EmptyList>No synced content yet.</EmptyList>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function EmptyList({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-group">
      <div className="rounded-field border border-dashed border-border px-group py-block text-label leading-[18px] text-text-secondary">
        {children}
      </div>
    </div>
  );
}

/**
 * A read-only transcript. Same treatment as the overlay: the question is a
 * bubble, the answer is prose on the surface.
 */
function Transcript({
  messages,
}: {
  messages: Array<{ id: string; role: string; content: string }>;
}) {
  return (
    <div className="sf-scrollbar min-h-0 flex-1 overflow-y-auto p-group">
      <div className="flex flex-col gap-group">
        {messages.map((message) => (
          <div
            key={message.id}
            className={message.role === 'user' ? 'flex justify-end' : 'flex flex-col'}
          >
            <div
              className={
                message.role === 'user'
                  ? userBubble
                  : 'text-body text-text-primary [overflow-wrap:anywhere]'
              }
            >
              <RichTextContent content={message.content} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
