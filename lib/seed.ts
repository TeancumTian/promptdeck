import type { PromptBlock, Project, TargetProfile } from './types';

export const SEED_PROFILES: TargetProfile[] = [
  {
    id: 'pf-jimeng',
    name: '即梦 · 中文画面描述',
    joiner: '，',
    negativeMode: 'append-natural',
    lang: 'zh',
    maxLength: 800,
  },
  {
    id: 'pf-chat-zh',
    name: '对话写作 · 中文（ChatGPT/Claude/Gemini）',
    joiner: '\n\n',
    negativeMode: 'append-natural',
    lang: 'zh',
    maxLength: null,
  },
  {
    id: 'pf-chat-en',
    name: 'Chat writing · English',
    joiner: '\n\n',
    negativeMode: 'append-natural',
    lang: 'en',
    maxLength: null,
  },
  {
    id: 'pf-generic',
    name: '通用逗号串（文生图英文）',
    joiner: ', ',
    negativeMode: 'separate-field',
    lang: 'en',
    maxLength: null,
  },
];

const now = () => Date.now();

export function seedProjects(): Project[] {
  return [
    {
      id: 'proj-default',
      name: '默认项目',
      color: '#7F77DD',
      profileId: 'pf-chat-zh',
      createdAt: now(),
      updatedAt: now(),
    },
  ];
}

export function seedBlocks(): PromptBlock[] {
  const t = now();
  const mk = (b: Omit<PromptBlock, 'createdAt' | 'updatedAt'>): PromptBlock => ({
    ...b,
    createdAt: t,
    updatedAt: t,
  });
  return [
    mk({
      id: 'blk-trunk-cyber',
      type: 'trunk',
      name: '夜晚赛博朋克街市',
      content: '夜晚的赛博朋克街头市场，雨后湿润的路面反射着霓虹光，人群熙攘',
      contentAlt:
        'a cyberpunk street market at night, wet pavement reflecting neon lights, bustling crowd',
      tags: ['示例', '场景'],
      projectIds: [],
    }),
    mk({
      id: 'blk-trunk-article',
      type: 'trunk',
      name: '写作模板：科普文章',
      content:
        '你是一名资深科普作者。请围绕「{{主题}}」写一篇面向{{读者|普通读者}}的文章，语气{{语气|轻松易懂}}，结构包含：引人入胜的开头、3 个核心要点、一个生活化的类比、简短的总结。',
      tags: ['示例', '写作', '模板'],
      projectIds: [],
    }),
    mk({
      id: 'blk-mod-cinematic',
      type: 'modifier',
      name: '电影感打光',
      content: '电影感打光，柔和的体积光',
      contentAlt: 'cinematic lighting, soft volumetric light',
      category: 'lighting',
      tags: ['打光'],
      projectIds: [],
    }),
    mk({
      id: 'blk-mod-35mm',
      type: 'modifier',
      name: '35mm 镜头',
      content: '35mm 镜头，浅景深',
      contentAlt: '35mm lens, shallow depth of field',
      category: 'camera',
      tags: ['镜头'],
      projectIds: [],
    }),
    mk({
      id: 'blk-mod-golden',
      type: 'modifier',
      name: '黄金时刻',
      content: '黄金时刻的暖色调光线',
      contentAlt: 'golden hour, warm tones',
      category: 'lighting',
      tags: ['打光'],
      projectIds: [],
    }),
    mk({
      id: 'blk-neg-quality',
      type: 'negative',
      name: '质量负向套餐',
      content: '模糊，低分辨率，畸形手指，水印，文字',
      contentAlt: 'blurry, lowres, bad anatomy, deformed hands, watermark, text',
      tags: ['质量'],
      projectIds: [],
    }),
    mk({
      id: 'blk-neg-writing',
      type: 'negative',
      name: '写作禁忌',
      content: '空洞的套话、堆砌形容词、"总而言之"式的结尾',
      tags: ['写作'],
      projectIds: [],
    }),
  ];
}
