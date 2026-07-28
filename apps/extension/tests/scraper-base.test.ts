import { describe, expect, it } from 'vitest';
import { deduplicateMessagesByContent, messageId, simpleHash } from '../src/lib/scrapers/base';
import type { ChatMessage } from '../src/lib/scrapers/types';

const msg = (role: 'user' | 'assistant', content: string, isStreaming = false): ChatMessage => ({
  id: 'ignored',
  role,
  content,
  isStreaming,
});

/**
 * This runs over every scrape of every site. Its job is to collapse the
 * duplicate nodes that a re-rendering chat UI produces — without eating real
 * repeated messages, which is the failure mode that silently drops content
 * from the model's context.
 */
describe('deduplicateMessagesByContent', () => {
  it('returns an empty array for empty input', () => {
    expect(deduplicateMessagesByContent([])).toEqual([]);
  });

  it('leaves distinct messages alone', () => {
    const out = deduplicateMessagesByContent([
      msg('user', 'hello'),
      msg('assistant', 'hi there'),
      msg('user', 'how are you'),
    ]);
    expect(out.map((m) => m.content)).toEqual(['hello', 'hi there', 'how are you']);
  });

  it('collapses a consecutive duplicate', () => {
    const out = deduplicateMessagesByContent([
      msg('assistant', 'same'),
      msg('assistant', 'same'),
      msg('assistant', 'same'),
    ]);
    expect(out).toHaveLength(1);
  });

  // The important one. Short replies genuinely recur in a conversation, and a
  // global dedupe would silently delete the later ones.
  it('keeps a repeated message that is not consecutive', () => {
    const out = deduplicateMessagesByContent([
      msg('user', 'Yes.'),
      msg('assistant', 'Understood.'),
      msg('user', 'Yes.'),
      msg('assistant', 'Understood.'),
      msg('user', 'Yes.'),
    ]);
    expect(out.map((m) => m.content)).toEqual([
      'Yes.',
      'Understood.',
      'Yes.',
      'Understood.',
      'Yes.',
    ]);
  });

  it('does not merge identical content from different roles', () => {
    const out = deduplicateMessagesByContent([msg('user', 'ping'), msg('assistant', 'ping')]);
    expect(out).toHaveLength(2);
  });

  it('preserves isStreaming if any message in a collapsed run had it', () => {
    const out = deduplicateMessagesByContent([
      msg('assistant', 'partial', false),
      msg('assistant', 'partial', true),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].isStreaming).toBe(true);
  });

  it('regenerates ids by output index so they stay contiguous after collapsing', () => {
    const out = deduplicateMessagesByContent([
      msg('user', 'a'),
      msg('user', 'a'),
      msg('assistant', 'b'),
    ]);
    expect(out.map((m) => m.id)).toEqual([messageId('a', 0), messageId('b', 1)]);
  });

  it('preserves message order', () => {
    const contents = ['one', 'two', 'three', 'four'];
    const out = deduplicateMessagesByContent(contents.map((c) => msg('user', c)));
    expect(out.map((m) => m.content)).toEqual(contents);
  });
});

describe('simpleHash', () => {
  it('is deterministic', () => {
    expect(simpleHash('hello world')).toBe(simpleHash('hello world'));
  });

  it('distinguishes different inputs', () => {
    expect(simpleHash('a')).not.toBe(simpleHash('b'));
  });

  it('handles an empty string without throwing', () => {
    expect(typeof simpleHash('')).toBe('string');
  });

  it('handles multi-byte characters', () => {
    expect(typeof simpleHash('日本語のテキスト')).toBe('string');
  });
});

describe('messageId', () => {
  it('combines index and content so identical content at different positions differs', () => {
    expect(messageId('same', 0)).not.toBe(messageId('same', 1));
  });

  it('is stable for the same content and index', () => {
    expect(messageId('same', 3)).toBe(messageId('same', 3));
  });

  it('only hashes the first 200 characters, so a long tail does not change the id', () => {
    const prefix = 'x'.repeat(200);
    expect(messageId(`${prefix}AAAA`, 0)).toBe(messageId(`${prefix}BBBB`, 0));
  });
});
