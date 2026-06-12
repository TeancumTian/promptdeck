import { defineConfig } from 'wxt';
import { CONTENT_MATCHES } from './lib/adapters';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'PromptDeck 提示词积木',
    description: 'AI 创作提示词管理：主干/修饰/负向分层拼装，按项目隔离，一键插入创作站点',
    permissions: [
      'storage',
      'unlimitedStorage',
      'sidePanel',
      'contextMenus',
      'clipboardWrite',
      'scripting',
    ],
    host_permissions: CONTENT_MATCHES,
    action: {
      default_title: 'PromptDeck — 打开拼装面板',
    },
    commands: {
      'open-palette': {
        // macOS 上 Alt(Option)+P 会向输入框合成 π 字符，改用真正的 Control 键
        suggested_key: { default: 'Alt+P', mac: 'MacCtrl+P' },
        description: '在当前页面打开提示词快速插入面板',
      },
    },
  },
});
