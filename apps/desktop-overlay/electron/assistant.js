/**
 * Assistant orchestration: turns an `assistant-ask` IPC payload into a
 * streaming LLM call and persists the resulting SideFlow chat.
 *
 * Extracted from `main.js` so the window/IPC plumbing stays in `main.js` and
 * this file owns the question → conversation → model → inference flow.
 */
const { assembleMessages } = require('./llm-context');
const { streamInference } = require('./llm-inference');

const NO_CHAT_CONTEXT_MESSAGE =
  'No captured chat is available yet. Open a supported page with the extension connected and let it sync context first.';

/**
 * Resolve which scraped conversation this turn is about.
 *
 * When the caller names a conversation, that wins — and if it is gone, we return
 * null rather than quietly answering about a different one. Switching context in
 * the overlay is asynchronous, so a question sent right after a switch would
 * otherwise be answered against the previous conversation with no indication
 * anything was wrong.
 *
 * @param {object} state
 * @param {string | null} [requestedId]
 */
function pickActiveConversation(state, requestedId) {
  if (typeof requestedId === 'string' && requestedId) {
    return state.conversations.find((item) => item.id === requestedId) ?? null;
  }
  return (
    state.conversations.find((item) => item.id === state.activeConversationId) ??
    state.conversations[0] ??
    null
  );
}

function pickModel(state) {
  return (
    state.connectedModels.find((m) => m.id === state.selectedModelId) ??
    state.connectedModels[0] ??
    null
  );
}

function buildSideflowChat({ conversation, existingChat, chatId, question, fullText }) {
  const now = Date.now();
  const resolvedId = existingChat?.id ?? chatId ?? `sideflow-${now}`;
  const prevMessages = existingChat?.messages ?? [];
  return {
    id: resolvedId,
    sourceConversationId: conversation.id,
    sourceLabel: `${conversation.site.toUpperCase()} • ${conversation.lastMessagePreview.slice(0, 72)}`,
    sourceSite: conversation.site,
    createdAt: existingChat?.createdAt ?? now,
    updatedAt: now,
    title: existingChat?.title ?? question.slice(0, 96),
    lastMessagePreview: fullText.slice(0, 180),
    messages: [
      ...prevMessages,
      { id: `sf-${now}-u`, role: 'user', content: question },
      { id: `sf-${now}-a`, role: 'assistant', content: fullText },
    ],
  };
}

/**
 * Run a single assistant turn.
 *
 * @param {object} deps
 * @param {object} deps.desktopStore
 * @param {(text: string) => void} deps.onChunk        - streamed text chunks from the model
 * @param {(fullText: string) => void} deps.onDone     - final text once the stream completes
 * @param {(error: string) => void} deps.onError       - terminal failure message
 * @param {() => void} deps.onSideflowChatPersisted    - hook to refresh listeners after persistence
 * @param {AbortSignal} [deps.signal]                  - cancels the stream mid-flight
 * @param {{ question?: unknown, conversationId?: string | null, mode?: 'regenerate' }} payload
 * @returns {Promise<{ ok: boolean, content: string, aborted?: boolean, code?: string }>}
 */
async function runAssistantTurn(
  { desktopStore, onChunk, onDone, onError, onSideflowChatPersisted, signal },
  payload,
) {
  const safePayload = payload ?? {};
  const requestedConversationId =
    typeof safePayload.conversationId === 'string' ? safePayload.conversationId : null;
  const conversation = pickActiveConversation(desktopStore.getState(), requestedConversationId);
  if (!conversation && requestedConversationId) {
    return {
      ok: false,
      code: 'conversation_changed',
      content: 'That conversation is no longer available. Pick another source and try again.',
    };
  }
  if (
    !conversation ||
    !Array.isArray(conversation.messages) ||
    conversation.messages.length === 0
  ) {
    return { ok: false, content: NO_CHAT_CONTEXT_MESSAGE };
  }

  const question = typeof safePayload.question === 'string' ? safePayload.question.trim() : '';
  if (!question) {
    return { ok: false, content: 'No question provided.' };
  }

  const state = desktopStore.getState();
  const model = pickModel(state);
  if (!model) {
    return {
      ok: false,
      content: 'No model is connected. Add one in the desktop app settings.',
    };
  }

  const provider = state.providers.find((p) => p.id === model.providerId) ?? null;
  if (provider?.needsKey && !provider?.keyConfigured) {
    return {
      ok: false,
      content: `API key for ${provider.label} is not configured. Add it in the desktop app settings.`,
    };
  }

  const apiKey = desktopStore.getApiKeyForProvider(model.providerId);
  if (provider?.needsKey && !apiKey) {
    return {
      ok: false,
      content: `Could not retrieve the API key for ${provider?.label ?? model.providerId}. Re-save it in settings.`,
    };
  }

  // Resolve the active follow-up thread for this conversation. A "pending" result
  // is a brand-new thread that has no persisted record yet — we keep its id but
  // treat its history as empty.
  const activeChat = desktopStore.getActiveSideflowChat(conversation.id);
  const activeChatId = activeChat?.id ?? null;
  const storedChat = activeChat && !activeChat.pending ? activeChat : null;

  // On regenerate, drop the last user+assistant pair so the question isn't
  // duplicated in history and the prior answer is replaced rather than appended.
  const existingChat =
    safePayload.mode === 'regenerate' && storedChat
      ? { ...storedChat, messages: storedChat.messages.slice(0, -2) }
      : storedChat;

  const messages = assembleMessages(conversation, existingChat, question, state.settings);

  onChunk('');

  try {
    const { text: fullText, aborted } = await streamInference({
      messages,
      apiKey,
      providerId: model.providerId,
      modelId: model.modelId ?? model.id,
      apiBaseUrl: provider?.apiBaseUrl,
      temperature: state.settings?.temperature,
      onChunk,
      signal,
    });

    // On a user-cancelled turn, finalize the visible bubble but do NOT persist
    // the truncated answer — a half-finished response would otherwise be fed
    // back as prior-turn context on every subsequent question.
    if (aborted) {
      onDone(fullText);
      return { ok: true, content: fullText, aborted: true };
    }

    const nextSideflowChat = buildSideflowChat({
      conversation,
      existingChat,
      chatId: activeChatId,
      question,
      fullText,
    });
    const updatedState = desktopStore.getState();
    const otherChats = updatedState.sideflowChats.filter((c) => c.id !== nextSideflowChat.id);
    desktopStore.replaceSideflowChats([nextSideflowChat, ...otherChats]);
    // Pin the pointer to the thread we just wrote (materializes a pending new
    // thread, and anchors the legacy fallback-to-most-recent case).
    desktopStore.setActiveSideflowChat({
      conversationId: conversation.id,
      chatId: nextSideflowChat.id,
    });

    onDone(fullText);
    onSideflowChatPersisted();
    return { ok: true, content: fullText, aborted: false };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown inference error';
    onError(errorMsg);
    return { ok: false, content: `Inference failed: ${errorMsg}` };
  }
}

module.exports = { runAssistantTurn };
