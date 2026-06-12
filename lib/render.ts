import type { Lang, PromptBlock, TargetProfile } from './types';

export interface AssembleInput {
  trunk: PromptBlock | null;
  modifiers: PromptBlock[];
  negatives: PromptBlock[];
  variableValues: Record<string, string>;
  profile: TargetProfile;
}

export interface VariableSpec {
  name: string;
  defaultValue: string | null;
}

export interface AssembleResult {
  positive: string;
  negative: string;
  /** 合并后的完整文本（按 negativeMode 决定 negative 如何并入） */
  full: string;
  warnings: string[];
  variables: VariableSpec[];
}

/** 变量占位符：{{名称}} 或 {{名称|默认值}}，名称支持中英文 */
const VAR_RE = /\{\{\s*([A-Za-z0-9_一-龥]+)\s*(?:\|([^}]*))?\}\}/g;

export function isMostlyChinese(text: string): boolean {
  const cjk = (text.match(/[一-鿿]/g) ?? []).length;
  const visible = text.replace(/\s/g, '').length;
  return visible > 0 && cjk / visible >= 0.3;
}

/** 按方言语言偏好在 content / contentAlt 间二选一 */
export function pickContent(block: PromptBlock, lang: Lang): string {
  const alt = block.contentAlt?.trim();
  if (lang === 'any' || !alt) return block.content;
  const primaryIsZh = isMostlyChinese(block.content);
  if (lang === 'zh') return primaryIsZh ? block.content : alt;
  return primaryIsZh ? alt : block.content;
}

export function extractVariables(texts: string[]): VariableSpec[] {
  const seen = new Map<string, VariableSpec>();
  for (const text of texts) {
    for (const m of text.matchAll(VAR_RE)) {
      const name = m[1];
      const def = m[2]?.trim() ?? null;
      if (!seen.has(name)) seen.set(name, { name, defaultValue: def });
      else if (def && !seen.get(name)!.defaultValue) {
        seen.set(name, { name, defaultValue: def });
      }
    }
  }
  return [...seen.values()];
}

function substitute(
  text: string,
  values: Record<string, string>,
  warnings: string[],
): string {
  return text.replace(VAR_RE, (raw, name: string, def: string | undefined) => {
    const value = values[name]?.trim() || def?.trim();
    if (value) return value;
    if (!warnings.includes(`变量「${name}」未填写`)) {
      warnings.push(`变量「${name}」未填写`);
    }
    return raw;
  });
}

function isCommaJoiner(joiner: string): boolean {
  const t = joiner.trim();
  return t === ',' || t === '，';
}

/** 逗号串模式下按分段去重（只去真正的重复段，保留先出现者） */
function dedupeSegments(text: string, joiner: string): string {
  const SHIELD = '\u0000';
  // 千分位逗号（1,000）不参与切分
  const shielded = text.replace(/(\d),(?=\d{3}(?:\D|$))/g, `$1${SHIELD}`);
  const parts = shielded
    .split(/[,，]/)
    .map((s) => s.replaceAll(SHIELD, ',').trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase().replace(/\s+/g, ' ').trim();
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(part);
  }
  return out.join(joiner);
}

export function assemble(input: AssembleInput): AssembleResult {
  const { profile, variableValues } = input;
  const warnings: string[] = [];

  const ordered = [input.trunk, ...input.modifiers].filter(
    (b): b is PromptBlock => b != null,
  );

  const rawTexts = [...ordered, ...input.negatives].map((b) =>
    pickContent(b, profile.lang),
  );
  const variables = extractVariables(rawTexts);

  const pieces = ordered
    .map((b) => substitute(pickContent(b, profile.lang), variableValues, warnings))
    .map((s) => s.trim())
    .filter(Boolean);

  let positive = pieces.join(profile.joiner);
  if (isCommaJoiner(profile.joiner)) {
    positive = dedupeSegments(positive, profile.joiner);
  }

  const negJoiner = profile.lang === 'en' ? ', ' : '，';
  let negative = input.negatives
    .map((b) => substitute(pickContent(b, profile.lang), variableValues, warnings))
    .map((s) => s.trim())
    .filter(Boolean)
    .join(negJoiner);
  negative = dedupeSegments(negative, negJoiner);

  let full = positive;
  if (negative) {
    switch (profile.negativeMode) {
      case 'omit':
        warnings.push('当前方言不支持负向提示词，输出时已忽略');
        break;
      case 'append-natural': {
        const tail =
          profile.lang === 'en' ? `Avoid: ${negative}` : `不要出现：${negative}`;
        full = positive ? `${positive}\n\n${tail}` : tail;
        break;
      }
      case 'separate-field':
        break;
    }
  }

  if (input.trunk == null && (pieces.length > 0 || negative)) {
    warnings.push('还没有选择主干提示词');
  }
  if (profile.maxLength && full.length > profile.maxLength) {
    warnings.push(`超出平台字数上限（${full.length}/${profile.maxLength}）`);
  }

  return { positive, negative, full, warnings, variables };
}
