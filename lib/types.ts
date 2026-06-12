export type BlockType = 'trunk' | 'modifier' | 'negative';

export type Lang = 'zh' | 'en' | 'any';

export type NegativeMode = 'omit' | 'append-natural' | 'separate-field';

export interface PromptBlock {
  id: string;
  type: BlockType;
  /** 显示名（通常中文标签），用于检索和列表展示 */
  name: string;
  /** 提示词正文（中文或英文） */
  content: string;
  /** 另一语言版本（可选）。输出时按平台方言的 lang 偏好自动二选一 */
  contentAlt?: string;
  /** 修饰词分类：style / lighting / camera / quality / other */
  category?: string;
  tags: string[];
  /** 所属项目，空数组 = 通用库（所有项目可见） */
  projectIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  /** 默认平台方言 */
  profileId: string;
  createdAt: number;
  updatedAt: number;
}

export interface Recipe {
  id: string;
  projectId: string;
  name: string;
  trunkId: string | null;
  modifierIds: string[];
  negativeIds: string[];
  variableValues: Record<string, string>;
  profileId: string;
  createdAt: number;
  updatedAt: number;
}

/** 平台方言：同一份词库，按目标平台变换输出格式 */
export interface TargetProfile {
  id: string;
  name: string;
  /** 块之间的连接符，如 '，'、', '、'\n\n' */
  joiner: string;
  negativeMode: NegativeMode;
  /** 语言偏好：决定 content / contentAlt 二选一 */
  lang: Lang;
  /** 平台字数上限，超出时预警 */
  maxLength: number | null;
}

export interface Settings {
  activeProjectId: string;
  schemaVersion: number;
}

export interface ExportBundle {
  schemaVersion: number;
  exportedAt: number;
  projects: Project[];
  blocks: PromptBlock[];
  recipes: Recipe[];
  profiles: TargetProfile[];
}

export interface InsertPayload {
  /** 合并后的完整文本（单输入框站点直接插这个） */
  full: string;
  positive: string;
  negative: string;
  mode: NegativeMode;
}
