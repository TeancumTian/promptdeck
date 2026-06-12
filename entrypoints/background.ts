import { ensureSeeded, saveBlock, newId } from '@/lib/storage';
import { CONTENT_MATCHES } from '@/lib/adapters';

const CONTENT_SCRIPT = 'content-scripts/content.js';

async function injectIntoOpenTabs(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: CONTENT_MATCHES });
    for (const tab of tabs) {
      if (tab.id != null) {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: [CONTENT_SCRIPT] })
          .catch(() => {});
      }
    }
  } catch {
    /* ignore */
  }
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    void ensureSeeded();
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'pd-save-selection',
        title: '保存为提示词（PromptDeck）',
        contexts: ['selection'],
      });
    });
    // manifest content_scripts 只在导航时注入，给安装/更新前已打开的目标站点补注入
    void injectIntoOpenTabs();
  });

  // 点击工具栏图标直接打开 Side Panel
  chrome.sidePanel
    ?.setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});

  // 划词右键 → 存入收藏箱（通用库 + inbox 标签，稍后在面板里整理分层）
  chrome.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId !== 'pd-save-selection') return;
    const text = info.selectionText?.trim();
    if (!text) return;
    const now = Date.now();
    void saveBlock({
      id: newId(),
      type: 'modifier',
      name: text.length > 18 ? `${text.slice(0, 18)}…` : text,
      content: text,
      tags: ['inbox'],
      projectIds: [],
      createdAt: now,
      updatedAt: now,
    }).then(() => {
      chrome.action.setBadgeText({ text: '✓' });
      chrome.action.setBadgeBackgroundColor({ color: '#1D9E75' });
      setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2000);
    });
  });

  // 快捷键 → 通知当前页面打开快速插入面板；失败则尝试补注入后重发一次
  chrome.commands.onCommand.addListener((command) => {
    if (command !== 'open-palette') return;
    void (async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) return;
      try {
        await chrome.tabs.sendMessage(tab.id, { type: 'PD_OPEN_PALETTE' });
      } catch {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: [CONTENT_SCRIPT],
          });
          await chrome.tabs.sendMessage(tab.id, { type: 'PD_OPEN_PALETTE' });
        } catch {
          /* 不在支持的站点上 */
        }
      }
    })();
  });
});
