import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BlockType,
  ExportBundle,
  PromptBlock,
  Project,
  Recipe,
  Settings,
  TargetProfile,
} from '@/lib/types';
import {
  db,
  deleteBlock,
  deleteRecipe,
  ensureSeeded,
  exportAll,
  importBundle,
  newId,
  saveBlock,
  saveProject,
  saveRecipe,
  saveSettings,
  subscribe,
} from '@/lib/storage';
import { assemble } from '@/lib/render';

interface Data {
  blocks: PromptBlock[];
  projects: Project[];
  recipes: Recipe[];
  profiles: TargetProfile[];
  settings: Settings;
}

interface Draft {
  id: string | null;
  type: BlockType;
  name: string;
  content: string;
  contentAlt: string;
  category: string;
  tags: string;
  scope: 'global' | 'project';
}

const TYPE_LABEL: Record<BlockType, string> = {
  trunk: '主干',
  modifier: '修饰',
  negative: '负向',
};

const CATEGORIES = ['style', 'lighting', 'camera', 'quality', 'other'];

const PROJECT_COLORS = ['#7F77DD', '#1D9E75', '#D85A30', '#D4537E', '#378ADD', '#BA7517'];

function emptyDraft(type: BlockType): Draft {
  return {
    id: null,
    type,
    name: '',
    content: '',
    contentAlt: '',
    category: '',
    tags: '',
    scope: 'global',
  };
}

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState('');
  const [trunkId, setTrunkId] = useState<string | null>(null);
  const [modIds, setModIds] = useState<string[]>([]);
  const [negIds, setNegIds] = useState<string[]>([]);
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [profileOverride, setProfileOverride] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [recipeName, setRecipeName] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    const [blocks, projects, recipes, profiles, settings] = await Promise.all([
      db.blocks(),
      db.projects(),
      db.recipes(),
      db.profiles(),
      db.settings(),
    ]);
    setData({ blocks, projects, recipes, profiles, settings });
  }

  useEffect(() => {
    void ensureSeeded().then(load);
    return subscribe(() => void load());
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }

  const activeProject = useMemo(() => {
    if (!data) return null;
    return (
      data.projects.find((p) => p.id === data.settings.activeProjectId) ??
      data.projects[0] ??
      null
    );
  }, [data]);

  const profile = useMemo(() => {
    if (!data) return null;
    const id = profileOverride ?? activeProject?.profileId;
    return data.profiles.find((p) => p.id === id) ?? data.profiles[0] ?? null;
  }, [data, profileOverride, activeProject]);

  const visibleBlocks = useMemo(() => {
    if (!data || !activeProject) return [];
    const q = query.trim().toLowerCase();
    return data.blocks.filter((b) => {
      const inProject =
        b.projectIds.length === 0 || b.projectIds.includes(activeProject.id);
      if (!inProject) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.content.toLowerCase().includes(q) ||
        (b.contentAlt ?? '').toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [data, activeProject, query]);

  const selection = useMemo(() => {
    if (!data) return { trunk: null, modifiers: [], negatives: [] };
    // 按 id + 类型双重校验：积木被改类型或删除后，陈旧 id 不再参与拼装
    const find = (id: string, type: BlockType) =>
      data.blocks.find((b) => b.id === id && b.type === type) ?? null;
    return {
      trunk: trunkId ? find(trunkId, 'trunk') : null,
      modifiers: modIds
        .map((id) => find(id, 'modifier'))
        .filter((b): b is PromptBlock => b != null),
      negatives: negIds
        .map((id) => find(id, 'negative'))
        .filter((b): b is PromptBlock => b != null),
    };
  }, [data, trunkId, modIds, negIds]);

  const result = useMemo(() => {
    if (!profile) return null;
    return assemble({
      trunk: selection.trunk,
      modifiers: selection.modifiers,
      negatives: selection.negatives,
      variableValues: varValues,
      profile,
    });
  }, [selection, varValues, profile]);

  if (!data || !activeProject || !profile) {
    return <div className="loading">加载中…</div>;
  }

  const projectRecipes = data.recipes.filter(
    (r) => r.projectId === activeProject.id,
  );

  function toggleTrunk(id: string) {
    setTrunkId((cur) => (cur === id ? null : id));
  }
  function toggleIn(list: string[], id: string): string[] {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  function moveMod(id: string, dir: -1 | 1) {
    setModIds((cur) => {
      const i = cur.indexOf(id);
      const j = i + dir;
      if (i === -1 || j < 0 || j >= cur.length) return cur;
      const next = cur.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function clearSelection() {
    setTrunkId(null);
    setModIds([]);
    setNegIds([]);
    setVarValues({});
  }

  async function switchProject(id: string) {
    await saveSettings({ ...data!.settings, activeProjectId: id });
    clearSelection();
    setProfileOverride(null);
  }

  async function createProject() {
    const name = newProjectName.trim();
    if (!name) return;
    const now = Date.now();
    const project: Project = {
      id: newId(),
      name,
      color: PROJECT_COLORS[data!.projects.length % PROJECT_COLORS.length],
      // 继承当前项目的真实默认方言，而不是临时切换预览用的 override
      profileId: activeProject!.profileId,
      createdAt: now,
      updatedAt: now,
    };
    await saveProject(project);
    await saveSettings({ ...data!.settings, activeProjectId: project.id });
    setNewProjectName('');
    setShowNewProject(false);
    clearSelection();
    setProfileOverride(null);
    showToast(`已创建项目「${name}」`);
  }

  async function saveDraft() {
    if (!draft) return;
    if (!draft.name.trim() || !draft.content.trim()) {
      showToast('名称和内容不能为空');
      return;
    }
    const now = Date.now();
    const existing = draft.id
      ? data!.blocks.find((b) => b.id === draft.id)
      : null;
    const block: PromptBlock = {
      id: draft.id ?? newId(),
      type: draft.type,
      name: draft.name.trim(),
      content: draft.content.trim(),
      contentAlt: draft.contentAlt.trim() || undefined,
      category: draft.category || undefined,
      tags: draft.tags
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean),
      projectIds: draft.scope === 'project' ? [activeProject!.id] : [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await saveBlock(block);
    // 改了类型的积木要从旧类型的选择槽里摘出来，避免占着 trunk 槽却无法取消
    if (existing && existing.type !== block.type) {
      if (existing.type === 'trunk') {
        setTrunkId((c) => (c === block.id ? null : c));
      } else if (existing.type === 'modifier') {
        setModIds((c) => c.filter((x) => x !== block.id));
      } else {
        setNegIds((c) => c.filter((x) => x !== block.id));
      }
    }
    setDraft(null);
    showToast(draft.id ? '已更新' : '已添加');
  }

  function editBlock(block: PromptBlock) {
    setDraft({
      id: block.id,
      type: block.type,
      name: block.name,
      content: block.content,
      contentAlt: block.contentAlt ?? '',
      category: block.category ?? '',
      tags: block.tags.join(', '),
      scope: block.projectIds.length > 0 ? 'project' : 'global',
    });
  }

  async function removeDraftBlock() {
    if (!draft?.id) return;
    await deleteBlock(draft.id);
    setTrunkId((c) => (c === draft.id ? null : c));
    setModIds((c) => c.filter((x) => x !== draft.id));
    setNegIds((c) => c.filter((x) => x !== draft.id));
    setDraft(null);
    showToast('已删除');
  }

  async function insertToPage() {
    if (!result) return;
    if (!result.full.trim()) {
      showToast('先选几块积木吧');
      return;
    }
    let reason: string | null = null; // null = 页面未注入 content script
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (tab?.id) {
        const res = await chrome.tabs.sendMessage(tab.id, {
          type: 'PD_INSERT',
          payload: {
            full: result.full,
            positive: result.positive,
            negative: result.negative,
            mode: profile!.negativeMode,
          },
        });
        if (res?.ok) {
          showToast(
            res.method === 'clipboard' ? '已复制，请手动粘贴' : '已插入页面',
          );
          return;
        }
        reason = res?.reason ?? 'insert-failed';
      }
    } catch {
      /* sendMessage 抛错 = 页面确实未注入 */
    }
    // 侧栏文档有焦点，剪贴板兜底由侧栏自己完成
    await navigator.clipboard.writeText(result.full);
    showToast(
      reason === 'no-target'
        ? '页面上没找到输入框，已复制，点击输入框后 Cmd+V 粘贴'
        : reason === 'insert-failed'
          ? '无法直接插入，已复制，请到页面按 Cmd+V 粘贴'
          : '当前页面未注入，已复制到剪贴板',
    );
  }

  async function copyText(text: string, label: string) {
    if (!text.trim()) return;
    await navigator.clipboard.writeText(text);
    showToast(`已复制${label}`);
  }

  async function saveAsRecipe() {
    const name = recipeName.trim();
    if (!name) {
      showToast('给配方起个名字');
      return;
    }
    const now = Date.now();
    await saveRecipe({
      id: newId(),
      projectId: activeProject!.id,
      name,
      trunkId,
      modifierIds: modIds,
      negativeIds: negIds,
      variableValues: varValues,
      profileId: profile!.id,
      createdAt: now,
      updatedAt: now,
    });
    setRecipeName('');
    showToast(`已保存配方「${name}」`);
  }

  function loadRecipe(recipe: Recipe) {
    // 配方可能引用已被删除的积木，载入时过滤并提示，避免静默输出残缺结果
    const ids = new Set(data!.blocks.map((b) => b.id));
    const trunk =
      recipe.trunkId && ids.has(recipe.trunkId) ? recipe.trunkId : null;
    const mods = recipe.modifierIds.filter((id) => ids.has(id));
    const negs = recipe.negativeIds.filter((id) => ids.has(id));
    const missing =
      (recipe.trunkId && !trunk ? 1 : 0) +
      (recipe.modifierIds.length - mods.length) +
      (recipe.negativeIds.length - negs.length);
    setTrunkId(trunk);
    setModIds(mods);
    setNegIds(negs);
    setVarValues(recipe.variableValues);
    setProfileOverride(recipe.profileId);
    showToast(
      missing > 0
        ? `已载入配方「${recipe.name}」（${missing} 个积木已被删除）`
        : `已载入配方「${recipe.name}」`,
    );
  }

  async function doExport() {
    const bundle = await exportAll();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `promptdeck-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function doImport(file: File) {
    try {
      const bundle = JSON.parse(await file.text()) as ExportBundle;
      const counts = await importBundle(bundle);
      showToast(`已导入 ${counts.blocks} 条提示词`);
    } catch {
      showToast('导入失败：不是有效的导出文件');
    }
  }

  function renderChips(type: BlockType) {
    const list = visibleBlocks.filter((b) => b.type === type);
    const isSelected = (id: string) =>
      type === 'trunk'
        ? trunkId === id
        : type === 'modifier'
          ? modIds.includes(id)
          : negIds.includes(id);
    const onToggle = (id: string) => {
      if (type === 'trunk') toggleTrunk(id);
      else if (type === 'modifier') setModIds((c) => toggleIn(c, id));
      else setNegIds((c) => toggleIn(c, id));
    };
    return (
      <section className={`section section-${type}`}>
        <div className="section-head">
          <h2>{TYPE_LABEL[type]}</h2>
          <button
            className="icon-btn"
            title={`新增${TYPE_LABEL[type]}提示词`}
            onClick={() => setDraft(emptyDraft(type))}
          >
            +
          </button>
        </div>
        <div className="chips">
          {list.length === 0 && <span className="empty">还没有词条</span>}
          {list.map((b) => (
            <span
              key={b.id}
              className={`chip chip-${type}${isSelected(b.id) ? ' on' : ''}`}
              title={b.content}
              onClick={() => onToggle(b.id)}
            >
              {b.name}
              {b.tags.includes('inbox') && <em className="inbox-mark">收</em>}
              <button
                className="chip-edit"
                title="编辑"
                onClick={(e) => {
                  e.stopPropagation();
                  editBlock(b);
                }}
              >
                ✎
              </button>
            </span>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="app">
      <header style={{ borderTop: `3px solid ${activeProject.color}` }}>
        <select
          value={activeProject.id}
          onChange={(e) => void switchProject(e.target.value)}
        >
          {data.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          className="icon-btn"
          title="新建项目"
          onClick={() => setShowNewProject((s) => !s)}
        >
          +
        </button>
      </header>

      {showNewProject && (
        <div className="row">
          <input
            placeholder="新项目名称"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void createProject()}
          />
          <button onClick={() => void createProject()}>创建</button>
        </div>
      )}

      <input
        className="search"
        placeholder="搜索：名称 / 内容 / 标签"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {draft && (
        <div className="editor">
          <div className="row">
            <select
              value={draft.type}
              onChange={(e) =>
                setDraft({ ...draft, type: e.target.value as BlockType })
              }
            >
              <option value="trunk">主干</option>
              <option value="modifier">修饰</option>
              <option value="negative">负向</option>
            </select>
            <input
              placeholder="名称（如：电影感打光）"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <textarea
            placeholder="提示词内容，支持 {{变量}} 和 {{变量|默认值}}"
            rows={3}
            value={draft.content}
            onChange={(e) => setDraft({ ...draft, content: e.target.value })}
          />
          <textarea
            placeholder="另一语言版本（可选，输出时按平台自动二选一）"
            rows={2}
            value={draft.contentAlt}
            onChange={(e) => setDraft({ ...draft, contentAlt: e.target.value })}
          />
          <div className="row">
            {draft.type === 'modifier' && (
              <select
                value={draft.category}
                onChange={(e) =>
                  setDraft({ ...draft, category: e.target.value })
                }
              >
                <option value="">分类（可选）</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            <input
              placeholder="标签，逗号分隔"
              value={draft.tags}
              onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
            />
            <select
              value={draft.scope}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  scope: e.target.value as 'global' | 'project',
                })
              }
            >
              <option value="global">通用库</option>
              <option value="project">仅当前项目</option>
            </select>
          </div>
          <div className="row">
            <button className="primary" onClick={() => void saveDraft()}>
              保存
            </button>
            <button onClick={() => setDraft(null)}>取消</button>
            {draft.id && (
              <button className="danger" onClick={() => void removeDraftBlock()}>
                删除
              </button>
            )}
          </div>
        </div>
      )}

      {renderChips('trunk')}
      {renderChips('modifier')}
      {renderChips('negative')}

      <section className="composer">
        <div className="section-head">
          <h2>拼装</h2>
          <select
            value={profile.id}
            onChange={(e) => setProfileOverride(e.target.value)}
          >
            {data.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {modIds.length > 1 && (
          <div className="order">
            {selection.modifiers.map((b) => (
              <span key={b.id} className="order-item">
                {b.name}
                <button onClick={() => moveMod(b.id, -1)} title="前移">
                  ↑
                </button>
                <button onClick={() => moveMod(b.id, 1)} title="后移">
                  ↓
                </button>
              </span>
            ))}
          </div>
        )}

        {result && result.variables.length > 0 && (
          <div className="vars">
            {result.variables.map((v) => (
              <label key={v.name}>
                <span>{v.name}</span>
                <input
                  placeholder={v.defaultValue ?? '填写变量值'}
                  value={varValues[v.name] ?? ''}
                  onChange={(e) =>
                    setVarValues({ ...varValues, [v.name]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
        )}

        <div className="preview">
          <div className="preview-meta">
            <span>
              {result?.full.length ?? 0} 字符
              {profile.maxLength ? ` / 上限 ${profile.maxLength}` : ''}
            </span>
            {(trunkId || modIds.length > 0 || negIds.length > 0) && (
              <button className="link" onClick={clearSelection}>
                清空选择
              </button>
            )}
          </div>
          <pre>{result?.full || '勾选上方积木，这里实时预览拼装结果'}</pre>
          {profile.negativeMode === 'separate-field' && result?.negative && (
            <pre className="neg">负向：{result.negative}</pre>
          )}
          {result?.warnings.map((w) => (
            <p key={w} className="warning">
              ⚠ {w}
            </p>
          ))}
        </div>

        <div className="row">
          <button className="primary" onClick={() => void insertToPage()}>
            插入页面
          </button>
          <button onClick={() => void copyText(result?.full ?? '', '')}>
            复制
          </button>
          {profile.negativeMode === 'separate-field' && (
            <button
              onClick={() => void copyText(result?.negative ?? '', '负向')}
            >
              复制负向
            </button>
          )}
        </div>
        <div className="row">
          <input
            placeholder="配方名（保存当前拼装）"
            value={recipeName}
            onChange={(e) => setRecipeName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void saveAsRecipe()}
          />
          <button onClick={() => void saveAsRecipe()}>存为配方</button>
        </div>
      </section>

      {projectRecipes.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>配方</h2>
          </div>
          <div className="chips">
            {projectRecipes.map((r) => (
              <span
                key={r.id}
                className="chip chip-recipe"
                onClick={() => loadRecipe(r)}
                title="点击载入"
              >
                {r.name}
                <button
                  className="chip-edit"
                  title="删除配方"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteRecipe(r.id).then(() => showToast('已删除配方'));
                  }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </section>
      )}

      <footer>
        <button onClick={() => void doExport()}>导出 JSON</button>
        <button onClick={() => fileInput.current?.click()}>导入 JSON</button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
            e.target.value = '';
          }}
        />
        <span className="tip">页面内：Ctrl+P（Mac）/ Alt+P，或连敲 // 快速插入</span>
      </footer>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
