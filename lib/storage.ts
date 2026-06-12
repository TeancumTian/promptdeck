import type {
  ExportBundle,
  PromptBlock,
  Project,
  Recipe,
  Settings,
  TargetProfile,
} from './types';
import { SEED_PROFILES, seedBlocks, seedProjects } from './seed';

const KEYS = {
  blocks: 'pd_blocks',
  projects: 'pd_projects',
  recipes: 'pd_recipes',
  profiles: 'pd_profiles',
  settings: 'pd_settings',
} as const;

export const SCHEMA_VERSION = 1;

export function newId(): string {
  return crypto.randomUUID();
}

async function get<T>(key: string, fallback: T): Promise<T> {
  const res = await chrome.storage.local.get(key);
  return (res[key] as T) ?? fallback;
}

async function set(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

/**
 * 串行化所有读-改-写操作。side panel 与 service worker 同源，
 * Web Locks 跨上下文生效，避免两边交错写互相覆盖丢数据。
 */
async function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  return navigator.locks.request('pd_storage_write', fn) as Promise<T>;
}

export const db = {
  blocks: () => get<PromptBlock[]>(KEYS.blocks, []),
  projects: () => get<Project[]>(KEYS.projects, []),
  recipes: () => get<Recipe[]>(KEYS.recipes, []),
  profiles: () => get<TargetProfile[]>(KEYS.profiles, []),
  settings: () =>
    get<Settings>(KEYS.settings, {
      activeProjectId: 'proj-default',
      schemaVersion: SCHEMA_VERSION,
    }),
};

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

export async function saveBlock(block: PromptBlock): Promise<void> {
  await withWriteLock(async () =>
    set(KEYS.blocks, upsert(await db.blocks(), block)),
  );
}

/** 删除积木，并级联清理所有配方里对它的引用 */
export async function deleteBlock(id: string): Promise<void> {
  await withWriteLock(async () => {
    await set(KEYS.blocks, (await db.blocks()).filter((b) => b.id !== id));
    const recipes = await db.recipes();
    const touched = recipes.some(
      (r) =>
        r.trunkId === id ||
        r.modifierIds.includes(id) ||
        r.negativeIds.includes(id),
    );
    if (touched) {
      await set(
        KEYS.recipes,
        recipes.map((r) => ({
          ...r,
          trunkId: r.trunkId === id ? null : r.trunkId,
          modifierIds: r.modifierIds.filter((x) => x !== id),
          negativeIds: r.negativeIds.filter((x) => x !== id),
        })),
      );
    }
  });
}

export async function saveProject(project: Project): Promise<void> {
  await withWriteLock(async () =>
    set(KEYS.projects, upsert(await db.projects(), project)),
  );
}

export async function deleteProject(id: string): Promise<void> {
  await withWriteLock(async () =>
    set(KEYS.projects, (await db.projects()).filter((p) => p.id !== id)),
  );
}

export async function saveRecipe(recipe: Recipe): Promise<void> {
  await withWriteLock(async () =>
    set(KEYS.recipes, upsert(await db.recipes(), recipe)),
  );
}

export async function deleteRecipe(id: string): Promise<void> {
  await withWriteLock(async () =>
    set(KEYS.recipes, (await db.recipes()).filter((r) => r.id !== id)),
  );
}

export async function saveSettings(settings: Settings): Promise<void> {
  await set(KEYS.settings, settings);
}

/** 首次安装时写入种子数据（幂等） */
export async function ensureSeeded(): Promise<void> {
  await withWriteLock(async () => {
    const [projects, profiles, blocks] = await Promise.all([
      db.projects(),
      db.profiles(),
      db.blocks(),
    ]);
    if (profiles.length === 0) await set(KEYS.profiles, SEED_PROFILES);
    if (projects.length === 0) await set(KEYS.projects, seedProjects());
    if (blocks.length === 0) await set(KEYS.blocks, seedBlocks());
  });
}

/** 监听任何数据变化（side panel / content script 跨上下文同步） */
export function subscribe(callback: () => void): () => void {
  const listener = (
    _changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ) => {
    if (area === 'local') callback();
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function exportAll(): Promise<ExportBundle> {
  const [projects, blocks, recipes, profiles] = await Promise.all([
    db.projects(),
    db.blocks(),
    db.recipes(),
    db.profiles(),
  ]);
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: Date.now(),
    projects,
    blocks,
    recipes,
    profiles,
  };
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === 'object' ? (v as Record<string, unknown>) : null;
}

function sanitizeBlocks(input: unknown): PromptBlock[] {
  if (!Array.isArray(input)) return [];
  return input.filter((raw): raw is PromptBlock => {
    const b = asRecord(raw);
    return (
      !!b &&
      typeof b.id === 'string' &&
      ['trunk', 'modifier', 'negative'].includes(b.type as string) &&
      typeof b.name === 'string' &&
      typeof b.content === 'string' &&
      isStringArray(b.tags) &&
      isStringArray(b.projectIds)
    );
  });
}

function sanitizeProjects(input: unknown): Project[] {
  if (!Array.isArray(input)) return [];
  return input.filter((raw): raw is Project => {
    const p = asRecord(raw);
    return (
      !!p &&
      typeof p.id === 'string' &&
      typeof p.name === 'string' &&
      typeof p.color === 'string' &&
      typeof p.profileId === 'string'
    );
  });
}

function sanitizeRecipes(input: unknown): Recipe[] {
  if (!Array.isArray(input)) return [];
  return input.filter((raw): raw is Recipe => {
    const r = asRecord(raw);
    return (
      !!r &&
      typeof r.id === 'string' &&
      typeof r.projectId === 'string' &&
      typeof r.name === 'string' &&
      (r.trunkId === null || typeof r.trunkId === 'string') &&
      isStringArray(r.modifierIds) &&
      isStringArray(r.negativeIds) &&
      typeof r.profileId === 'string'
    );
  });
}

function sanitizeProfiles(input: unknown): TargetProfile[] {
  if (!Array.isArray(input)) return [];
  return input.filter((raw): raw is TargetProfile => {
    const p = asRecord(raw);
    return (
      !!p &&
      typeof p.id === 'string' &&
      typeof p.name === 'string' &&
      typeof p.joiner === 'string' &&
      ['omit', 'append-natural', 'separate-field'].includes(
        p.negativeMode as string,
      ) &&
      ['zh', 'en', 'any'].includes(p.lang as string)
    );
  });
}

/** 按 id 合并导入，updatedAt 新者胜。畸形条目被过滤，全部无效时抛错 */
export async function importBundle(bundle: ExportBundle): Promise<{
  blocks: number;
  projects: number;
  recipes: number;
}> {
  if (bundle == null || typeof bundle !== 'object') {
    throw new Error('invalid bundle');
  }
  const inBlocks = sanitizeBlocks(bundle.blocks);
  const inProjects = sanitizeProjects(bundle.projects);
  const inRecipes = sanitizeRecipes(bundle.recipes);
  const inProfiles = sanitizeProfiles(bundle.profiles);
  if (
    inBlocks.length + inProjects.length + inRecipes.length + inProfiles.length ===
    0
  ) {
    throw new Error('empty bundle');
  }

  const mergeById = <T extends { id: string; updatedAt?: number }>(
    current: T[],
    incoming: T[],
  ): T[] => {
    const map = new Map(current.map((x) => [x.id, x]));
    for (const item of incoming) {
      const existing = map.get(item.id);
      if (!existing || (item.updatedAt ?? 0) >= (existing.updatedAt ?? 0)) {
        map.set(item.id, item);
      }
    }
    return [...map.values()];
  };

  return withWriteLock(async () => {
    const [projects, blocks, recipes, profiles] = await Promise.all([
      db.projects(),
      db.blocks(),
      db.recipes(),
      db.profiles(),
    ]);
    await Promise.all([
      set(KEYS.projects, mergeById(projects, inProjects)),
      set(KEYS.blocks, mergeById(blocks, inBlocks)),
      set(KEYS.recipes, mergeById(recipes, inRecipes)),
      set(KEYS.profiles, mergeById(profiles, inProfiles)),
    ]);
    return {
      blocks: inBlocks.length,
      projects: inProjects.length,
      recipes: inRecipes.length,
    };
  });
}
