/**
 * 文本插入引擎：三级策略链。
 * ① textarea/input → 原生 setter + input 事件（兼容 React/Vue 受控组件）
 * ② contenteditable → execCommand('insertText') 或合成 paste 事件（ProseMirror/Slate/Quill）
 * ③ 全部失败 → 剪贴板兜底
 */
export type InsertMethod =
  | 'native-setter'
  | 'execCommand'
  | 'paste-event'
  | 'clipboard';

export function isTextInput(
  el: Element | null,
): el is HTMLTextAreaElement | HTMLInputElement {
  return (
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement &&
      ['text', 'search', 'url', ''].includes(el.type))
  );
}

export function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  if (isTextInput(el)) return true;
  return el instanceof HTMLElement && el.isContentEditable;
}

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    getComputedStyle(el).visibility !== 'hidden'
  );
}

/** 优先用当前聚焦的可编辑元素，否则按适配器选择器找第一个可见的输入框 */
export function findTarget(selector?: string): HTMLElement | null {
  const active = document.activeElement;
  if (active && active !== document.body && isEditableElement(active)) {
    return active as HTMLElement;
  }
  if (selector) {
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>(selector),
    )) {
      if (isEditableElement(el) && isVisible(el)) return el;
    }
  }
  return null;
}

function setNativeValue(
  el: HTMLTextAreaElement | HTMLInputElement,
  value: string,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** 合成 paste 事件。编辑器处理了粘贴会 preventDefault，此时 dispatchEvent 返回 false */
function firePaste(el: HTMLElement, text: string): boolean {
  try {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const ev = new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    });
    const notHandled = el.dispatchEvent(ev);
    return !notHandled;
  } catch {
    return false;
  }
}

export async function insertInto(
  el: HTMLElement,
  text: string,
): Promise<InsertMethod> {
  el.focus();

  if (isTextInput(el)) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    setNativeValue(el, next);
    try {
      const pos = start + text.length;
      el.setSelectionRange(pos, pos);
    } catch {
      /* input 类型不支持 selection 时忽略 */
    }
    return 'native-setter';
  }

  if (el.isContentEditable) {
    if (text.includes('\n')) {
      if (firePaste(el, text)) return 'paste-event';
      if (document.execCommand('insertText', false, text)) return 'execCommand';
    } else {
      if (document.execCommand('insertText', false, text)) return 'execCommand';
      if (firePaste(el, text)) return 'paste-event';
    }
  }

  // 文档失焦时异步剪贴板必然 reject（如从侧栏驱动插入），快速失败交给上层兜底
  if (!document.hasFocus()) throw new Error('clipboard-unfocused');
  await navigator.clipboard.writeText(text);
  return 'clipboard';
}

/** 删除光标前一个字符（用于吃掉 "//" 触发符） */
export function deleteCharBeforeCaret(el: HTMLElement): void {
  if (isTextInput(el)) {
    const pos = el.selectionStart ?? 0;
    if (pos <= 0) return;
    setNativeValue(el, el.value.slice(0, pos - 1) + el.value.slice(pos));
    try {
      el.setSelectionRange(pos - 1, pos - 1);
    } catch {
      /* ignore */
    }
    return;
  }
  if (el.isContentEditable) {
    document.execCommand('delete');
  }
}

/** 读取光标前 n 个字符；选区未折叠（有选中文本）时返回 null，表示不应触发 */
export function textBeforeCaret(el: HTMLElement, n: number): string | null {
  if (isTextInput(el)) {
    if (el.selectionStart !== el.selectionEnd) return null;
    const pos = el.selectionStart ?? 0;
    return el.value.slice(Math.max(0, pos - n), pos);
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const { anchorNode, anchorOffset } = sel;
  if (anchorNode?.nodeType !== Node.TEXT_NODE) return '';
  return (
    anchorNode.textContent?.slice(Math.max(0, anchorOffset - n), anchorOffset) ??
    ''
  );
}
