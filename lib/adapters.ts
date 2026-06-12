/**
 * 站点适配器：纯数据配置。站点改版时只需要改这里（将来可改为远程热更新 JSON）。
 */
export interface SiteAdapter {
  id: string;
  name: string;
  /** location.host 的后缀匹配 */
  hosts: string[];
  /** 主输入框选择器（逗号分隔多个备选） */
  inputSelector: string;
  /** 该站点的默认平台方言 */
  profileId: string;
}

export const ADAPTERS: SiteAdapter[] = [
  {
    id: 'jimeng',
    name: '即梦',
    hosts: ['jimeng.jianying.com', 'dreamina.capcut.com'],
    inputSelector: 'textarea',
    profileId: 'pf-jimeng',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    hosts: ['gemini.google.com'],
    inputSelector: '.ql-editor[contenteditable="true"], div[contenteditable="true"]',
    profileId: 'pf-chat-zh',
  },
  {
    id: 'notebooklm',
    name: 'NotebookLM',
    hosts: ['notebooklm.google.com'],
    inputSelector: 'textarea, div[contenteditable="true"]',
    profileId: 'pf-chat-zh',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    inputSelector: '#prompt-textarea, div[contenteditable="true"].ProseMirror',
    profileId: 'pf-chat-zh',
  },
  {
    id: 'claude',
    name: 'Claude',
    hosts: ['claude.ai'],
    inputSelector: 'div[contenteditable="true"].ProseMirror, div[contenteditable="true"]',
    profileId: 'pf-chat-zh',
  },
];

export function getAdapter(host: string): SiteAdapter | null {
  for (const adapter of ADAPTERS) {
    if (adapter.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
      return adapter;
    }
  }
  return null;
}

/** content script 注入范围（与 ADAPTERS 保持一致） */
export const CONTENT_MATCHES = [
  '*://jimeng.jianying.com/*',
  '*://dreamina.capcut.com/*',
  '*://gemini.google.com/*',
  '*://notebooklm.google.com/*',
  '*://chatgpt.com/*',
  '*://chat.openai.com/*',
  '*://claude.ai/*',
];
