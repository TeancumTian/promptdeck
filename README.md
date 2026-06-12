# PromptDeck 提示词积木

> 帮 AI 创作者管理提示词的 Chrome 扩展：主干 / 修饰 / 负向三层积木，按项目隔离，拼装后按平台方言输出，一键插入创作站点。
>
> A Chrome extension for AI creators: organize prompts as composable blocks (core / modifier / negative), scope them by project, assemble with platform-aware output, and insert into AI sites with one click.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Chrome](https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white)
![Built with WXT](https://img.shields.io/badge/built%20with-WXT-67d55e)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)

## ✨ 特性

- **三层积木拼装** — 提示词拆成主干（core）/ 修饰（modifier）/ 负向（negative）三类积木，勾选即拼装，实时预览
- **项目隔离** — 不同创作项目的积木互不干扰，切换项目即切换工作台
- **平台方言输出** — 同一组积木，按目标平台自动选择中文 / 英文版本、负向词输出格式
- **一键插入** — 在支持的站点直接把拼装结果填入输入框（绝不自动发送）
- **页面内快速面板** — 在输入框连敲 `//` 或按快捷键（Mac `Ctrl+P` / Windows `Alt+P`）唤起快速插入面板
- **划词收藏** — 任意网页选中文本 → 右键「保存为提示词」，存入收藏箱
- **变量填空** — 支持 `{{变量}}` 与 `{{变量|默认值}}`，拼装时填空
- **双语词条** — 一条积木可同时保存中 / 英文版本，输出时按平台方言自动二选一
- **数据自由** — 本地存储零上传，侧边栏底部随时导出 / 导入 JSON

## 🌐 支持站点

| 站点 | 域名 |
|------|------|
| 即梦 / Dreamina | `jimeng.jianying.com` / `dreamina.capcut.com` |
| Gemini | `gemini.google.com` |
| NotebookLM | `notebooklm.google.com` |
| ChatGPT | `chatgpt.com` |
| Claude | `claude.ai` |

其他页面可用「复制」按钮 + 手动粘贴。站点适配器是纯数据配置（见 [lib/adapters.ts](lib/adapters.ts)），欢迎提 PR 增加新站点。

## 📦 安装

目前需手动加载（尚未上架 Chrome Web Store）：

1. 克隆仓库并构建：

   ```bash
   git clone https://github.com/TeancumTian/promptdeck.git
   cd promptdeck
   npm install
   npm run build
   ```

2. 打开 `chrome://extensions`，开启右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选择 `.output/chrome-mv3` 目录

## 🚀 使用

- 点击工具栏图标打开**侧边栏**：勾选积木 → 实时预览 → 插入页面 / 复制
- 在支持站点的输入框里连敲 `//`（行首或空格后）或按快捷键（Mac：`Ctrl+P`，Windows：`Alt+P`）：唤起**快速插入面板**
- 任意网页划词 → 右键「**保存为提示词**」：存入收藏箱（带 inbox 标签）
- 侧边栏底部可**导出 / 导入 JSON**（备份与迁移）

## 🛠 开发

```bash
npm install
npm run dev      # 开发模式（自动打开带扩展的 Chrome，热更新）
npm run build    # 产物输出到 .output/chrome-mv3
npm run zip      # 打包成可分发的 zip
```

技术栈：[WXT](https://wxt.dev)（Manifest V3）+ React 19 + TypeScript。

## 🏗 架构

```
lib/
├── types.ts      # 数据模型：PromptBlock / Project / Recipe / TargetProfile
├── render.ts     # 拼装渲染管线（纯函数）：变量替换 → 去重 → 负向三态输出
├── insert.ts     # 文本插入引擎三级策略链：原生 setter → execCommand → 合成 paste → 剪贴板
├── adapters.ts   # 站点适配器（纯数据，将来可远程热更新）
├── palette.ts    # 页面内快速插入面板（Shadow DOM）
├── storage.ts    # chrome.storage.local 封装
└── seed.ts       # 首次安装的示例数据
entrypoints/
├── background.ts # 后台：右键菜单、快捷键、侧边栏开关
├── content.ts    # 内容脚本：插入执行、// 触发器、快速面板宿主
└── sidepanel/    # 侧边栏主工作区（React）
```

- 存储：`chrome.storage.local`（unlimitedStorage），**本地优先、零上传**
- 插入失败时自动降级为剪贴板兜底

## 🔒 产品红线

- **只填入输入框，绝不自动发送**（尊重各平台 ToS）
- **数据永远可一键导出**，没有任何锁定
- 站点适配器失效时自动降级为剪贴板兜底，功能永不完全失效

## 🤝 贡献

欢迎 Issue 与 PR：

- 新站点适配只需在 [lib/adapters.ts](lib/adapters.ts) 增加一条数据配置
- 提 PR 前请确认 `npm run build` 通过

## 📄 许可证

[MIT](LICENSE) © 2026 TeancumTian
