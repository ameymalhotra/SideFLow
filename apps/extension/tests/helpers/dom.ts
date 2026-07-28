import { JSDOM } from 'jsdom';

/**
 * Run `fn` against a DOM built from `html`, served from `url`.
 *
 * The scrapers reach for bare `document` and `window` rather than taking a root,
 * because in production they run inside the page. So rather than refactoring
 * them for testability, this swaps the globals for the duration of the call and
 * restores them afterwards. `url` matters: the conversation-id extractors read
 * `window.location`.
 */
export function withDom<T>(html: string, url: string, fn: () => T): T {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true });

  const globals = ['window', 'document', 'Node', 'Element', 'HTMLElement', 'MutationObserver'];
  const saved = new Map<string, unknown>();
  for (const key of globals) {
    saved.set(key, (globalThis as Record<string, unknown>)[key]);
  }

  const w = dom.window as unknown as Record<string, unknown>;
  (globalThis as Record<string, unknown>).window = dom.window;
  (globalThis as Record<string, unknown>).document = dom.window.document;
  (globalThis as Record<string, unknown>).Node = w.Node;
  (globalThis as Record<string, unknown>).Element = w.Element;
  (globalThis as Record<string, unknown>).HTMLElement = w.HTMLElement;
  (globalThis as Record<string, unknown>).MutationObserver = w.MutationObserver;

  try {
    return fn();
  } finally {
    for (const [key, value] of saved) {
      (globalThis as Record<string, unknown>)[key] = value;
    }
    dom.window.close();
  }
}

/** Count querySelectorAll calls made during `fn`, as a crude cost measure. */
export function countSelectorCalls<T>(fn: () => T): { result: T; calls: number } {
  const proto = (globalThis as Record<string, unknown>).Element as typeof Element;
  const docProto = (globalThis as Record<string, unknown>).document as Document;
  let calls = 0;

  const originalElement = proto.prototype.querySelectorAll;
  const originalDocument = Object.getPrototypeOf(docProto).querySelectorAll;

  proto.prototype.querySelectorAll = function patched(this: Element, selector: string) {
    calls++;
    return originalElement.call(this, selector);
  };
  Object.getPrototypeOf(docProto).querySelectorAll = function patched(
    this: Document,
    selector: string,
  ) {
    calls++;
    return originalDocument.call(this, selector);
  };

  try {
    return { result: fn(), calls };
  } finally {
    proto.prototype.querySelectorAll = originalElement;
    Object.getPrototypeOf(docProto).querySelectorAll = originalDocument;
  }
}
