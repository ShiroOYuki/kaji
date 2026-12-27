// Kaji 的 MCP 伺服器：讓使用者自己的 Agent 讀配方說明、格式和詞綴資料，檢查配方後送進 Kaji。
// 核心原則：保持中立，不指定、不檢查也不限制資料來源；這裡不連任何網站。
// 由 Kaji.exe 以 Node 模式執行（ELECTRON_RUN_AS_NODE），透過 stdio 和 Agent 溝通，所以 stdout 不能印其他東西。
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import modsJson from '../../data/mods.json';
import recipesJson from '../../data/recipes.json';
import skill from '../../skill/kaji-recipe/SKILL.md';
import { version } from '../../package.json';
import { advise, modList, validate, wrap, type Pool, type Recipe, type Side } from '../core';
import { Store } from '../main/store';

const pools = modsJson as unknown as Pool[];
const dir = process.env.KAJI_USER_DATA || join(process.env.APPDATA ?? '', 'Kaji');
// 每次呼叫都重讀，Kaji 開著時改的配方和設定才會是最新的
const open = () => new Store(dir, pools, recipesJson.recipes as unknown as Recipe[], Intl.DateTimeFormat().resolvedOptions().locale);

const GUIDE = `以下是 Kaji 的 kaji-recipe skill。透過 MCP 使用時，請把其中的檔案換成對應的工具：
- references/pools.md → list_item_classes
- references/pools/<pool>.md 與 references/mods.json → list_mods
- references/example.json → get_recipe，例如 id「dueling-wand-crit-caster」
- node scripts/validate.mjs → validate_recipes
- 請使用者匯入 JSON → save_recipes，會直接送進 Kaji

${skill.replace(/^---[\s\S]*?---\s*/, '')}`;

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (t: string) => ({ ...text(t), isError: true });
const poolId = z.string().describe('裝備類別 id，取自 list_item_classes，例如 boots-str-int');
const recipeInput = z.object({
  id: z.string().describe('英數和連字號；沿用既有 id 會覆蓋那份配方'),
  name: z.string(),
  pool: poolId,
  bases: z.array(z.string()).optional().describe('基底英文名；空陣列代表整個類別'),
  target: z.string().optional().describe('適用流派或賣給誰'),
  minIlvl: z.number().optional(),
  mods: z.array(z.object({
    id: z.string().describe('詞綴 id，從 list_mods 原樣複製'),
    priority: z.enum(['must', 'good', 'ok', 'avoid']),
    minTier: z.number().int().optional().describe('最低可接受的階級，1 最好'),
    note: z.string().optional(),
  })).describe('順序就是優先順序'),
  goals: z.array(z.object({ name: z.string(), n: z.number().int(), mods: z.array(z.string()) })).optional().describe('停手目標，每個是「從 mods 任選 n 條」'),
  stop: z.array(z.string()).optional(),
  notes: z.string().optional(),
  sources: z.array(z.string()).optional().describe('選填，參考過的網址'),
});
const recipesInput = z.object({ recipes: z.array(recipeInput).min(1).max(20) });

function check(recipes: unknown) {
  const o = validate(wrap(recipes as Recipe[]), pools);
  const notes = [...o.warnings, ...o.recipes.flatMap(r => advise(r, pools.find(p => p.id === r.pool)!))];
  const report = [`可匯入 ${o.recipes.length} 份，錯誤 ${o.errors.length}，注意 ${notes.length}`, ...o.errors.map(e => '錯誤：' + e), ...notes.map(w => '注意：' + w)].join('\n');
  return { ...o, report };
}

serveStdio(() => {
  const server = new McpServer({ name: 'kaji', title: 'Kaji 做裝速查', version }, {
    instructions: 'Kaji 是 Path of Exile 2 的做裝浮窗。要整理或修改做裝配方時，先呼叫 get_recipe_guide 讀完規則，再用 list_mods 查詞綴 id，用 validate_recipes 檢查，最後用 save_recipes 送進 Kaji。name、target、note、notes 用使用者的語言寫。資料來源由使用者決定，Kaji 不過問；請遵守來源網站的規定。',
  });
  // 使用者可以在 Kaji 的設定裡關掉
  const guarded = <A extends unknown[], R>(fn: (...a: A) => R) => (...a: A) => (open().settings.agentAccess ? fn(...a) : fail('使用者在 Kaji 的設定裡關閉了 Agent 連線。'));
  const read = { readOnlyHint: true, openWorldHint: false };

  server.registerTool('get_recipe_guide', { title: '配方製作說明', description: '整理 Kaji 配方的規則與 JSON 格式。製作或修改配方前先讀。', inputSchema: z.object({}), annotations: read }, guarded(() => text(GUIDE)));

  server.registerTool('list_item_classes', { title: '裝備類別', description: '列出全部裝備類別的 id、中英文名稱；指定 pool 時列出該類別的基底。', inputSchema: z.object({ pool: poolId.optional() }), annotations: read }, guarded(({ pool }) => {
    if (!pool) return text(pools.map(p => `${p.id} | ${p.zh} | ${p.en}`).join('\n'));
    const p = pools.find(x => x.id === pool);
    return p ? text(p.bases.map(b => `${b.en} | ${b.zh ?? ''} | 物等 ${b.l ?? 1}`).join('\n')) : fail(`沒有「${pool}」這個類別，請用 list_item_classes 查 id。`);
  }));

  server.registerTool('list_mods', {
    title: '詞綴清單', description: '列出一個裝備類別的詞綴：id、前後綴、中英文、最高階數值與物等、階數、權重。依大項分段。', annotations: read,
    inputSchema: z.object({ pool: poolId, side: z.enum(['prefix', 'suffix', 'corrupted']).optional().describe('只列一種'), query: z.string().optional().describe('中英文或 id 的關鍵字') }),
  }, guarded(({ pool, side, query }) => {
    const p = pools.find(x => x.id === pool);
    if (!p) return fail(`沒有「${pool}」這個類別，請用 list_item_classes 查 id。`);
    const t: Side | undefined = side && ({ prefix: 'p', suffix: 's', corrupted: 'x' } as const)[side], q = query?.trim().toLowerCase();
    const list = modList(p, m => (!t || m.t === t) && (!q || `${m.id} ${m.zh} ${m.en}`.toLowerCase().includes(q)));
    return text(list || '沒有符合的詞綴。');
  }));

  server.registerTool('list_recipes', { title: '現有配方', description: '列出 Kaji 裡的配方，包含內建、使用者自己的，以及還在等使用者確認的。', inputSchema: z.object({ pool: poolId.optional() }), annotations: read }, guarded(({ pool }) => {
    const store = open(), s = store.state([]), fit = (r: Recipe) => !pool || r.pool === pool;
    const line = (r: Recipe, tag: string) => `${r.id} | ${r.name} | ${r.pool} | ${tag}`;
    const lines = [...s.recipes.filter(fit).map(r => line(r, s.mine.includes(r.id) ? '使用者的' : '內建')), ...s.pending.flatMap(p => p.recipes.filter(fit).map(r => line(r, '等使用者確認')))];
    return text(lines.join('\n') || '沒有配方。');
  }));

  server.registerTool('get_recipe', { title: '讀取配方', description: '取得一份配方的完整 JSON，可以當範例，或修改後用同一個 id 存回。', inputSchema: z.object({ id: z.string() }), annotations: read }, guarded(({ id }) => {
    const r = open().state([]).recipes.find(x => x.id === id);
    return r ? text(JSON.stringify(wrap([r]), null, 2)) : fail(`沒有 id 是「${id}」的配方，請用 list_recipes 查。`);
  }));

  server.registerTool('validate_recipes', { title: '檢查配方', description: '檢查配方格式、詞綴 id 和排名是否完整，不會存檔。', inputSchema: recipesInput, annotations: read }, guarded(({ recipes }) => {
    const o = check(recipes);
    return o.errors.length ? fail(o.report) : text(o.report);
  }));

  server.registerTool('save_recipes', {
    title: '送進 Kaji', description: '檢查後把配方送進 Kaji。預設要由使用者在 Kaji 主視窗按「加入」才會生效。有錯誤時整批不送。', inputSchema: recipesInput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, guarded(({ recipes }) => {
    const o = check(recipes);
    if (o.errors.length) return fail('沒有送出。\n' + o.report);
    const store = open(), mine = store.state([]).mine;
    store.addPending(o.recipes, server.server.getClientVersion()?.name ?? '');
    const over = o.recipes.filter(r => mine.includes(r.id)).map(r => r.name);
    return text([
      store.settings.agentConfirm ? '已送到 Kaji。請告訴使用者：打開 Kaji 主視窗，按「加入」後配方才會生效。' : '已送到 Kaji，會直接加入；Kaji 沒開著的話，下次開啟時加入。',
      over.length && `會覆蓋使用者自己的配方：${over.join('、')}`, o.report,
    ].filter(Boolean).join('\n'));
  }));

  server.registerResource('guide', 'kaji://guide', { title: 'Kaji 配方製作說明', mimeType: 'text/markdown' }, uri => {
    if (!open().settings.agentAccess) throw new Error('使用者在 Kaji 的設定裡關閉了 Agent 連線。');
    return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GUIDE }] };
  });
  return server;
}, { onerror: e => console.error(e.message) });
