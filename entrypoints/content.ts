import { CONTENT_MATCHES, getAdapter } from '@/lib/adapters';
import type { InsertPayload } from '@/lib/types';
import {
  findTarget,
  insertInto,
  isEditableElement,
  textBeforeCaret,
  deleteCharBeforeCaret,
} from '@/lib/insert';
import { isPaletteOpen, openPalette, toast } from '@/lib/palette';

const TEARDOWN_EVENT = 'promptdeck:teardown';

export default defineContentScript({
  matches: CONTENT_MATCHES,
  main() {
    // 扩展更新后旧 content script 会变成孤儿：先驱逐旧实例，再注册自己的退场监听
    window.dispatchEvent(new CustomEvent(TEARDOWN_EVENT));
    let dead = false;
    window.addEventListener(TEARDOWN_EVENT, () => {
      dead = true;
    });

    const adapter = getAdapter(location.host);

    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (dead) return;
      if (msg?.type === 'PD_OPEN_PALETTE') {
        void openPalette(adapter);
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'PD_INSERT') {
        void handleInsert(msg.payload as InsertPayload).then(sendResponse);
        return true;
      }
    });

    // 在输入框内连敲 "//" 唤起面板。
    // 只在第一个 '/' 位于输入起点或空白之后才触发，避免劫持 URL（https://）等正常输入
    document.addEventListener(
      'keydown',
      (e) => {
        if (dead || e.key !== '/' || e.isComposing || isPaletteOpen()) return;
        const target = e.target as HTMLElement;
        if (!isEditableElement(target)) return;
        const before = textBeforeCaret(target, 2);
        if (before === null || !before.endsWith('/')) return;
        const prev = before.slice(0, -1);
        if (prev !== '' && !/\s/.test(prev)) return;
        e.preventDefault();
        e.stopPropagation();
        deleteCharBeforeCaret(target);
        void openPalette(adapter);
      },
      true,
    );

    async function handleInsert(
      payload: InsertPayload,
    ): Promise<{ ok: boolean; method?: string; reason?: string }> {
      const target = findTarget(adapter?.inputSelector);
      if (!target) return { ok: false, reason: 'no-target' };
      try {
        const method = await insertInto(target, payload.full);
        if (method === 'clipboard') {
          toast('无法直接插入，已复制到剪贴板，请按 Cmd+V 粘贴');
        } else if (payload.mode === 'separate-field' && payload.negative) {
          toast('已插入正向提示词，负向请在面板单独复制');
        } else {
          toast('已插入提示词');
        }
        return { ok: true, method };
      } catch {
        return { ok: false, reason: 'insert-failed' };
      }
    }
  },
});
