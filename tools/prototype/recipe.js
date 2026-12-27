// Kaji 配方格式：驗證、匯出、給 AI 的說明、物品文字解析。
// 網頁和 skill 的 scripts/validate.mjs 共用這一份。
(function (root) {
  const PRIORITY = { '': '未排', must: '必要', good: '優先', ok: '可用', avoid: '避開' };
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const newId = () => 'r-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const wrap = recipes => ({ format: 'kaji-recipe', version: 1, recipes });
  const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  const list = (v, n, len) => Array.isArray(v) ? v.map(x => str(x, len)).filter(Boolean).slice(0, n) : [];

  // 每邊至少要排出的條數；「避開」不算。
  const MIN_RANKED = 5;
  // 回傳 { p, s }：前綴、後綴各排了幾條，以及還差幾條才滿 MIN_RANKED。
  function ranked(recipe, pool) {
    const side = t => {
      const n = recipe.mods.filter(m => m.priority !== 'avoid' && pool.mods.some(d => d.id === m.id && d.t === t)).length;
      return { n, short: Math.max(0, MIN_RANKED - n) };
    };
    return { p: side('p'), s: side('s') };
  }

  // 權重：w 是單一數字（各階相同）或由 T1 排起的陣列；沒有 w 代表查不到。
  const weightAt = (m, i) => m.w == null ? null : Array.isArray(m.w) ? m.w[i] : m.w;
  // 這條詞綴在指定物等能出的權重總和；maxTier 限制只算 T1 到 T(maxTier)。
  function weight(m, ilvl, maxTier) {
    if (m.src || m.w == null) return null;
    return m.tiers.reduce((sum, z, i) => sum + (z.l <= ilvl && (!maxTier || i < maxTier) ? weightAt(m, i) : 0), 0);
  }
  // 指定物等和基底下，前綴或後綴池的總權重。
  function poolWeight(pool, side, ilvl, base) {
    const no = (pool.bases.find(b => b.en === base) || {}).no || [];
    return pool.mods.reduce((sum, m) => sum + (m.t === side && !no.includes(m.id) ? weight(m, ilvl) || 0 : 0), 0);
  }

  // 輸入可以是字串或物件；接受完整檔案、配方陣列、單一配方，以及包在 ``` 裡的內容。
  function validate(input, pools) {
    const out = { recipes: [], errors: [], warnings: [] };
    let data = input;
    if (typeof input === 'string') {
      const m = input.match(/```(?:json)?\s*([\s\S]*?)```/);
      try { data = JSON.parse((m ? m[1] : input).trim().replace(/^\uFEFF/, '')); }
      catch (e) { out.errors.push('JSON 格式錯誤：' + e.message); return out; }
    }
    if (data && data.version > 1) out.warnings.push('檔案版本比較新，可能有欄位讀不到');
    const arr = Array.isArray(data) ? data : data && Array.isArray(data.recipes) ? data.recipes : data && data.mods ? [data] : null;
    if (!arr) { out.errors.push('找不到 recipes 陣列'); return out; }
    const seen = new Set();
    arr.forEach((r, i) => {
      const who = `第 ${i + 1} 份「${str(r && r.name, 40) || '未命名'}」`;
      if (!r || typeof r !== 'object') { out.errors.push(who + '不是物件'); return; }
      const pool = pools.find(p => p.id === r.pool);
      if (!pool) { out.errors.push(`${who}：pool「${r.pool}」不存在`); return; }
      if (!Array.isArray(r.mods) ) { out.errors.push(who + '：缺少 mods 陣列'); return; }
      let id = str(r.id, 60);
      if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(id)) { out.warnings.push(`${who}：id 只能用英數和連字號，已改用新的 id`); id = newId(); }
      if (seen.has(id)) { out.errors.push(`${who}：id「${id}」重複`); return; }
      seen.add(id);
      const used = new Set(), mods = [];
      r.mods.forEach(m => {
        const def = m && pool.mods.find(x => x.id === m.id);
        if (!def) { out.warnings.push(`${who}：略過不存在的詞綴 id「${m && m.id}」`); return; }
        if (used.has(m.id)) { out.warnings.push(`${who}：略過重複的「${m.id}」`); return; }
        if (!m.priority || !PRIORITY[m.priority]) { out.warnings.push(`${who}：「${m.id}」的 priority 無效，已略過`); return; }
        used.add(m.id);
        const o = { id: m.id, priority: m.priority };
        if (m.minTier != null) {
          if (Number.isInteger(m.minTier) && m.minTier >= 1 && m.minTier <= def.tiers.length) o.minTier = m.minTier;
          else out.warnings.push(`${who}：「${m.id}」只有 T1 到 T${def.tiers.length}，minTier 已移除`);
        }
        const note = str(m.note, 120); if (note) o.note = note;
        mods.push(o);
      });
      const bases = list(r.bases, 40, 60).filter(b => {
        const hit = pool.bases.some(x => x.en === b);
        if (!hit) out.warnings.push(`${who}：略過不存在的基底「${b}」`);
        return hit;
      });
      bases.forEach(b => {
        const no = pool.bases.find(x => x.en === b).no || [];
        mods.filter(m => m.priority !== 'avoid' && no.includes(m.id)).forEach(m => out.warnings.push(`${who}：${b} 敲不出「${m.id}」`));
      });
      const rk = ranked({ mods }, pool);
      for (const [k, zh] of [['p', '前綴'], ['s', '後綴']]) if (rk[k].short) out.warnings.push(`${who}：${zh}只排了 ${rk[k].n} 條，至少要 ${MIN_RANKED} 條（不含避開）`);
      const lv = Number(r.minIlvl);
      out.recipes.push({
        id, name: str(r.name, 80) || '未命名配方', pool: pool.id, bases, target: str(r.target, 120),
        minIlvl: lv >= 1 && lv <= 100 ? Math.round(lv) : 1, updated: str(r.updated, 10) || today(), mods,
        stop: list(r.stop, 20, 200), notes: str(r.notes, 1000), sources: list(r.sources, 20, 400)
      });
    });
    return out;
  }

  const SOURCE = { desecrated: '褻瀆', alloy: '合金', genesis: '創世樹' };
  const weightText = m => m.src || m.w == null ? '權重未知' : `T1 權重 ${m.we ? '約 ' : ''}${weightAt(m, 0)}，全階合計 ${weight(m, 100)}`;
  const modLine = m => `${m.id} | ${m.t === 'p' ? '前綴' : '後綴'}${m.src ? '・' + SOURCE[m.src] : ''} | ${m.zh} | ${m.en} | T1=${m.tiers[0].v.join('、')}（物等 ${m.tiers[0].l}），共 ${m.tiers.length} 階 | ${weightText(m)}`;

  function prompt(pool) {
    return `你要把 Path of Exile 2 的攻略、筆記或配裝整理成「Kaji 做裝配方」JSON。

規則
1. 只輸出一個 JSON，不要加說明文字。
2. pool 一定是 "${pool.id}"。mods 的 id 只能從下方清單原樣複製，找不到對應的就不要寫，改記在 notes。
3. mods 的陣列順序就是優先順序，同一個 priority 內越前面越重要。
4. priority：must 是沒有就不值得做；good 是有會明顯加價；ok 是可以接受；avoid 是佔位的廢詞。
5. 每件裝備最多 3 條前綴和 3 條後綴，所以 must 的前綴和後綴各不超過 3 條。但前綴和後綴都必須各排出至少 5 條（avoid 不算），讓人在敲不到首選時知道退而求其次選什麼。來源不夠 5 條就用 ok 補滿，並在 note 寫「屬推測」。
6. minTier 是最低可接受的階級，1 是最好。來源沒提到就省略，不要猜。
7. stop 是停手點，例如哪些組合可以直接賣。來源沒提到就給空陣列，不要自己編價格。
8. 權重越低越難敲到，只用來判斷難度，不要因為權重高就把詞綴排前面。
9. 推測的內容要在 note 或 notes 寫明是推測。sources 只放實際看過的 https 網址。

格式範例
${JSON.stringify(wrap([{ id: 'my-recipe-id', name: '配方名稱', pool: pool.id, bases: pool.bases.slice(-1).map(b => b.en), target: '賣給誰或適用流派', minIlvl: 80, updated: today(), mods: [{ id: pool.mods[0].id, priority: 'must', minTier: 2, note: '選填' }], stop: [], notes: '', sources: [] }]), null, 2)}

可用基底（bases 用英文名，空陣列代表不限）
${pool.bases.map(b => b.en + (b.zh ? '（' + b.zh + '）' : '')).join('、')}

可用詞綴：id | 位置 | 中文 | 英文 | 最高階 | 權重
${pool.mods.map(modLine).join('\n')}

接下來是要整理的內容：
`;
  }

  // 遊戲內 Ctrl+C 的文字。防具用三種防禦值判斷屬性組合。
  function parseItem(text, pools) {
    const t = String(text), out = {};
    const lv = t.match(/(?:物品等級|Item Level)\s*[:：]\s*(\d+)/i);
    if (lv) out.ilvl = Math.min(100, +lv[1]);
    const lines = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    let end = lines.findIndex(l => /^-{4,}$/.test(l)); if (end < 0) end = 6;
    const head = lines.slice(0, end), hits = [];
    for (const p of pools) for (const b of p.bases) for (const n of [b.zh, b.en]) if (n && head.some(l => l === n || l.endsWith(n) || l.includes(n + ' '))) hits.push([n.length, p.id, b.en]);
    hits.sort((a, b) => b[0] - a[0]);
    if (hits.length) { out.pool = hits[0][1]; out.base = hits[0][2]; return out; }
    const c = (t.match(/(?:物品種類|Item Class)\s*[:：]\s*(.+)/i) || [])[1];
    if (!c) return out;
    const name = c.trim().toLowerCase(), alias = { 頭部: 'helmet', 頭盔: 'helmet', 胸甲: 'body-armour', 護身符: 'amulet', 項鍊: 'amulet', 戰杖: 'quarterstaff', 法器: 'focus', 符咒: 'talisman' };
    const plural = { staves: 'staff', wands: 'wand', foci: 'focus', quarterstaves: 'quarterstaff', 'body armours': 'body-armour', helmets: 'helmet' };
    const key = alias[c.trim()] || plural[name];
    const def = /(?:^|\n)\s*(?:護甲|Armour)\s*[:：]/.test(t) * 1 + /(?:^|\n)\s*(?:閃避值?|Evasion Rating)\s*[:：]/.test(t) * 2 + /(?:^|\n)\s*(?:能量護盾|Energy Shield)\s*[:：]/.test(t) * 4;
    const suf = { 1: 'str', 2: 'dex', 4: 'int', 3: 'str-dex', 5: 'str-int', 6: 'dex-int', 7: 'str-dex-int' }[def];
    const found = pools.find(p => p.id === key || p.zh === c.trim() || p.id === name.replace(/ /g, '-') || p.id + 's' === name.replace(/ /g, '-')) ||
      pools.find(p => suf && p.id.endsWith('-' + suf) && (p.id === key + '-' + suf || p.zh.startsWith(c.trim() + '（') || p.id === name.replace(/ /g, '-') + '-' + suf));
    if (found) out.pool = found.id;
    return out;
  }

  const api = { PRIORITY, SOURCE, MIN_RANKED, ranked, weight, weightAt, poolWeight, today, newId, wrap, validate, prompt, modLine, parseItem };
  root.Kaji = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
