/**
 * 页面内快速插入面板（Shadow DOM，纯原生实现，保持体积小）。
 * 唤起方式：Alt+P 快捷键，或在输入框内连敲 "//"。
 */
import type { SiteAdapter } from './adapters';
import type { PromptBlock } from './types';
import { db } from './storage';
import { pickContent } from './render';
import { findTarget, insertInto, isEditableElement } from './insert';

const TYPE_LABEL: Record<string, string> = {
  trunk: '主干',
  modifier: '修饰',
  negative: '负向',
};
const TYPE_COLOR: Record<string, string> = {
  trunk: '#7F77DD',
  modifier: '#1D9E75',
  negative: '#D85A30',
};

let host: HTMLDivElement | null = null;
let shadow: ShadowRoot | null = null;
let lastFocus: HTMLElement | null = null;
let currentAdapter: SiteAdapter | null = null;
let visibleBlocks: PromptBlock[] = [];
let filtered: PromptBlock[] = [];
let selectedIndex = 0;
let paletteLang: 'zh' | 'en' | 'any' = 'any';

const STYLE = `
  .pd-overlay { position: fixed; inset: 0; z-index: 2147483646; }
  .pd-panel {
    position: fixed; top: 18%; left: 50%; transform: translateX(-50%);
    width: 460px; max-width: 92vw; z-index: 2147483647;
    background: #fff; color: #1a1a1a;
    border: 1px solid rgba(0,0,0,0.12); border-radius: 12px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.18);
    font: 13px/1.5 -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    overflow: hidden;
  }
  .pd-input {
    width: 100%; box-sizing: border-box; border: none; outline: none;
    padding: 12px 14px; font-size: 14px; font-family: inherit;
    border-bottom: 1px solid rgba(0,0,0,0.08); background: transparent; color: inherit;
  }
  .pd-list { max-height: 320px; overflow-y: auto; margin: 0; padding: 6px; list-style: none; }
  .pd-item { display: flex; gap: 8px; align-items: baseline; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
  .pd-item.sel { background: rgba(127,119,221,0.12); }
  .pd-dot { flex-shrink: 0; width: 8px; height: 8px; border-radius: 50%; align-self: center; }
  .pd-name { font-weight: 500; white-space: nowrap; }
  .pd-preview { color: rgba(0,0,0,0.45); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .pd-empty { padding: 16px; text-align: center; color: rgba(0,0,0,0.4); }
  .pd-hint { padding: 6px 14px 10px; font-size: 11px; color: rgba(0,0,0,0.35); border-top: 1px solid rgba(0,0,0,0.06); }
  .pd-toast {
    position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%);
    z-index: 2147483647; background: rgba(20,20,20,0.92); color: #fff;
    padding: 8px 16px; border-radius: 8px; font: 13px/1.4 -apple-system, "PingFang SC", sans-serif;
    transition: opacity 0.3s; pointer-events: none;
  }
  @media (prefers-color-scheme: dark) {
    .pd-panel { background: #232323; color: #ececec; border-color: rgba(255,255,255,0.14); }
    .pd-input { border-bottom-color: rgba(255,255,255,0.1); }
    .pd-preview { color: rgba(255,255,255,0.45); }
    .pd-empty { color: rgba(255,255,255,0.4); }
    .pd-hint { color: rgba(255,255,255,0.35); border-top-color: rgba(255,255,255,0.08); }
    .pd-item.sel { background: rgba(127,119,221,0.25); }
  }
`;

function ensureHost(): ShadowRoot {
  if (shadow) return shadow;
  host = document.createElement('div');
  host.id = 'promptdeck-palette-host';
  shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  shadow.appendChild(style);
  document.documentElement.appendChild(host);
  return shadow;
}

export function toast(message: string): void {
  const root = ensureHost();
  root.querySelectorAll('.pd-toast').forEach((n) => n.remove());
  const el = document.createElement('div');
  el.className = 'pd-toast';
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 350);
  }, 1800);
}

export function isPaletteOpen(): boolean {
  return !!shadow?.querySelector('.pd-panel');
}

export function closePalette(): void {
  shadow?.querySelectorAll('.pd-overlay, .pd-panel').forEach((n) => n.remove());
}

function renderList(listEl: HTMLUListElement, query: string): void {
  const q = query.trim().toLowerCase();
  filtered = visibleBlocks.filter((b) => {
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      b.content.toLowerCase().includes(q) ||
      (b.contentAlt ?? '').toLowerCase().includes(q) ||
      b.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
  selectedIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1));
  listEl.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'pd-empty';
    empty.textContent = '没有匹配的提示词';
    listEl.appendChild(empty);
    return;
  }
  filtered.slice(0, 50).forEach((block, i) => {
    const li = document.createElement('li');
    li.className = 'pd-item' + (i === selectedIndex ? ' sel' : '');
    const dot = document.createElement('span');
    dot.className = 'pd-dot';
    dot.style.background = TYPE_COLOR[block.type] ?? '#888';
    dot.title = TYPE_LABEL[block.type] ?? block.type;
    const name = document.createElement('span');
    name.className = 'pd-name';
    name.textContent = block.name;
    const preview = document.createElement('span');
    preview.className = 'pd-preview';
    preview.textContent = pickContent(block, paletteLang);
    li.append(dot, name, preview);
    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      void choose(block);
    });
    li.addEventListener('mousemove', () => {
      if (selectedIndex !== i) {
        selectedIndex = i;
        listEl
          .querySelectorAll('.pd-item')
          .forEach((n, j) => n.classList.toggle('sel', j === selectedIndex));
      }
    });
    listEl.appendChild(li);
  });
}

async function choose(block: PromptBlock): Promise<void> {
  closePalette();
  const text = pickContent(block, paletteLang);
  const target =
    lastFocus && document.contains(lastFocus)
      ? lastFocus
      : findTarget(currentAdapter?.inputSelector);
  if (!target) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`已复制「${block.name}」，请粘贴到输入框`);
    } catch {
      toast('没有找到输入框，复制也失败了');
    }
    return;
  }
  try {
    const method = await insertInto(target, text);
    if (method === 'clipboard') {
      toast(`无法直接插入，已复制「${block.name}」，请按 Cmd+V 粘贴`);
    } else {
      toast(`已插入「${block.name}」`);
    }
  } catch {
    try {
      await navigator.clipboard.writeText(text);
      toast(`已复制「${block.name}」，请按 Cmd+V 粘贴`);
    } catch {
      toast('插入失败');
    }
  }
}

export async function openPalette(adapter: SiteAdapter | null): Promise<void> {
  if (isPaletteOpen()) {
    closePalette();
    return;
  }
  currentAdapter = adapter;
  const active = document.activeElement;
  lastFocus =
    active instanceof HTMLElement &&
    active !== document.body &&
    isEditableElement(active)
      ? active
      : null;

  const [blocks, settings, profiles] = await Promise.all([
    db.blocks(),
    db.settings(),
    db.profiles(),
  ]);
  const profile = profiles.find((p) => p.id === adapter?.profileId);
  paletteLang = profile?.lang ?? 'any';
  visibleBlocks = blocks.filter(
    (b) =>
      b.projectIds.length === 0 ||
      b.projectIds.includes(settings.activeProjectId),
  );
  selectedIndex = 0;

  const root = ensureHost();
  closePalette();

  const overlay = document.createElement('div');
  overlay.className = 'pd-overlay';
  overlay.addEventListener('mousedown', () => closePalette());

  const panel = document.createElement('div');
  panel.className = 'pd-panel';

  const input = document.createElement('input');
  input.className = 'pd-input';
  input.placeholder = '搜索提示词…（↑↓ 选择，回车插入，Esc 关闭）';

  const list = document.createElement('ul');
  list.className = 'pd-list';

  const hint = document.createElement('div');
  hint.className = 'pd-hint';
  hint.textContent = adapter
    ? `当前站点：${adapter.name} · 库内 ${visibleBlocks.length} 条`
    : `库内 ${visibleBlocks.length} 条`;

  panel.append(input, list, hint);
  root.append(overlay, panel);

  renderList(list, '');
  input.focus();

  input.addEventListener('input', () => {
    selectedIndex = 0;
    renderList(list, input.value);
  });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      closePalette();
      lastFocus?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIndex = Math.min(selectedIndex + 1, filtered.length - 1);
      renderList(list, input.value);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIndex = Math.max(selectedIndex - 1, 0);
      renderList(list, input.value);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const block = filtered[selectedIndex];
      if (block) void choose(block);
    }
  });
}
