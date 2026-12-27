// 從 poe2db 補上兩種資料：每條詞綴的互斥群組（f），以及一般詞綴池以外的特殊來源詞綴。
import { basesOf, entries, shape, values } from './poe2db.mjs';

const RUNES = ['chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'destruction'];
const SRC = { bloodmark: 'bloodmark', corrupted: 'corrupted', corruption_upgrade: 'sacrifice', breach_otherworldly: 'otherworldly', essence: 'essence', perfect_essence: 'essence', ...Object.fromEntries(RUNES.map(r => [r, 'rune'])) };
const VIAL = { Rithva: "瑞瑟瓦的血瓶 Bloodvial of Rithva", Sevira: "瑟薇拉的血瓶 Bloodvial of Sevira" };
const RUNE = { chronomancy: "Uhtred's Sidereus", marksman: "Kolr's Hunt", decay: "Katla's Gloom", soul: "Medved's Tending", berserking: "Vorana's Carnage", destruction: "Thrud's Might" };

// 來源資料本身的缺漏
const WRONG = ['EnergyShieldRechargeBlockedRecently@abyss', 'ParryDebuffMagnitude@abyss', 'ParryDuration@abyss', 'ElementalDamageTakenGoesToEnergyShield@abyss']; // 塔盾沒有這幾條
const ALIAS = { // 兩邊英文寫法不同的詞綴
  AdditionalAmmo: 'AdditionalAmmo', 'AttacksChainAdditionalTimes@abyss': 'Chain',
  'SpiritReservationEfficiency@abyss': 'SpiritReservationEfficiency', WarcriesExertAnAdditionalAttack: 'WarcriesExertAnAdditionalAttack', 'WarcriesExertAnAdditionalAttack@abyss': 'WarcriesExertAnAdditionalAttack',
  'GrenadeCooldownUse@abyss': 'GrenadeCooldownUse', 'PhysicalTakenAsLightningAndGlancingWhilActiveBlocking@abyss': 'PhysicalDamageTakenAsLightningWhileActiveBlocking+BlockDamageTakenWhileActiveBlocking',
};
const FIX_ZH = { 'Grants Skill: Sigil of Power': '賦予技能：咒符之力' };

const NOT_DROPPED = new Set(['Energy Blade', 'Temporal Blade', 'Primordial Blade', 'Golden Mantle', 'Golden Flame', 'Golden Shield']); // 技能產生或只有傳奇

const squash = s => s.replace(/[#\d.+()—–\s-]/g, '').replace(/\breduced/g, 'increased').toLowerCase();
const isArmour = id => /^(body-armour|helmet|gloves|boots)-/.test(id) || ['focus', 'buckler', 'tower-shield', 'targe', 'crest-shield'].includes(id);

function from(pool, e) {
  if (e.kind === 'bloodmark') {
    const own = Object.keys(VIAL).filter(k => e.tags.includes(k)).map(k => VIAL[k]);
    if (own.length) return own.join('、');
    if (pool.id === 'belt') return `${VIAL.Sevira}、艾爾德拉的血瓶 Bloodvial of Eldra`;
    return isArmour(pool.id) ? '艾爾德拉的血瓶 Bloodvial of Eldra' : '科馬凱的血瓶 Bloodvial of Komaki';
  }
  if (e.kind === 'corrupted') return '瓦爾寶珠 Vaal Orb';
  if (e.kind === 'corruption_upgrade') return e.title;
  if (e.kind === 'breach_otherworldly') return '創生之樹，或畸變的鎖骨 Altered Collarbone';
  if (RUNES.includes(e.kind)) return `${e.title} ${RUNE[e.kind]}`;
  return `${e.item} ${e.itemEn}`;
}

/** "(30—-50)" 這種正負號寫反的範圍一律取絕對值；"(-25—-15)" 是真的負數，保留。小的寫前面。 */
const range = v => {
  const m = v.match(/^(-?[\d.]+)–(-?[\d.]+)$/);
  if (!m) return v;
  const mixed = m[1].startsWith('-') !== m[2].startsWith('-');
  return [m[1], m[2]].map(x => (mixed ? Math.abs(x) : Number(x))).sort((a, b) => a - b).join('–');
};
const top = t => Math.max(0, ...t.v.flatMap(v => v.split('–').map(x => Math.abs(Number(x)))));

/** 同一種文字的各階合成一條；每階都相同的固定數字直接寫進文字。 */
function build(rows, id, src, where) {
  const text = lang => {
    const vs = rows.map(r => values(r[lang]).map(range));
    const keep = vs[0].map((v, i) => v.includes('–') || vs.some(x => x[i] !== v));
    let i = -1;
    return { template: shape(rows[0][lang]).replace(/#/g, () => (keep[++i] ? '#' : vs[0][i])), v: vs.map(x => x.filter((_, k) => keep[k])) };
  };
  const zh = text('zh'), en = text('en');
  const order = JSON.stringify(zh.v) === JSON.stringify(en.v);
  const tiers = rows.map((r, i) => ({ l: r.level, v: zh.v[i], ...(src === 'essence' && r.itemEn ? { e: [r.itemEn] } : {}) }))
    .filter((t, i, all) => all.findIndex(o => o.l === t.l && String(o.v) === String(t.v)) === i)
    .sort((a, b) => b.l - a.l || top(b) - top(a));
  const zhLines = zh.template.split(' / '), enLines = en.template.split(' / ');
  // 一句話在遊戲裡折成兩行時，顯示用的文字接回一句，比對用的 tx 仍照遊戲分行
  const wrapped = zhLines.length !== enLines.length || enLines.slice(0, -1).some(l => /\b(?:on|to|can)$/.test(l));
  const mod = { id, t: rows[0].t, zh: wrapped ? zhLines.join('') : zh.template, en: wrapped ? enLines.join(' ') : en.template, tiers, src, from: where };
  mod.tx = zhLines.length === enLines.length ? enLines.map((e, i) => [e, zhLines[i]]) : zhLines.map(z => [z]);
  mod.zh = mod.zh.replace(/([\u4e00-\u9fff]) (?=[\u4e00-\u9fff])/g, '$1');
  if (rows[0].family) mod.f = rows[0].family.split('+');
  if (!/[\u4e00-\u9fff]/.test(mod.zh)) mod.nt = 1;
  return { mod, order };
}

/** 交易站的中文和遊戲裡的可能語序不同，也有交易站查不到的。編年史的文字和遊戲一致，補進比對用的 tx；只有一個數字的連顯示一起換。 */
function gameText(m, hit, report) {
  if (!m.tx || !/[\u4e00-\u9fff]/.test(hit.zh)) return;
  const bare = s => s.replace(/[#\d\s+.]/g, '');
  const zh = shape(hit.zh), parts = zh.split(' / ');
  if (bare(zh) === bare(m.tx.map(t => t[1] ?? '').join(' / '))) {
    // 中文的數字順序和英文不同時，數值改照中文排，顯示才不會填錯格
    const want = values(hit.zh).map(range), tier = m.tiers.find(t => t.l === hit.level);
    if (tier && bare(m.zh) === bare(zh) && String(tier.v) !== String(want) && String([...tier.v].sort()) === String([...want].sort())) {
      const at = want.map(v => tier.v.indexOf(v));
      for (const t of m.tiers) t.v = at.map(i => t.v[i]);
      report.reordered.add(m.zh);
    }
    return;
  }
  // 英文在遊戲裡折成兩行、中文一行的，合成一行比對
  if (parts.length === m.tx.length) m.tx = m.tx.map((t, i) => [t[0], parts[i], ...t.slice(1).filter(x => x !== parts[i])]);
  else m.tx = [[m.tx.map(t => t[0]).join(' '), parts.join('')]];
  const n = s => (s.match(/#/g) ?? []).length;
  if (n(zh) === 1 && n(m.zh) === 1) m.zh = zh;
  report.gameText.add(m.zh);
}

const words = s => s.replace(/\([^)]*\)|[^A-Za-z ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 9).map(w => w[0].toUpperCase() + w.slice(1)).join('');

// 舊資料沒有、整類由編年史建立的裝備。編年史沒有這類的權重（全部是佔位值 1），
// 用其他武器同一條詞綴的權重推估；陷阱專屬的和能力值比照各武器專屬詞綴的常見值。
const NEW_POOLS = [{ id: 'trap', zh: '陷阱', cat: '雙手武器', en: 'Trap', after: 'crossbow', like: ['claw', 'dagger', 'spear', 'bow', 'crossbow'],
  own: { IncreaseSocketedGemLevel: ['GlobalIncreaseTrapSkillGemLevelWeapon', [50, 125, 250, 375]], TrapCooldownRecoveryWeapon: ['TrapCooldownRecoveryWeapon', 500], TrapGlobalLimit: ['TrapGlobalLimit', 500], Dexterity: ['Dexterity', 750], Intelligence: ['Intelligence', 750] } }];

/** 新類別的詞綴沿用其他武器相同詞綴的 id 與權重 */
function borrow(pools, conf, mod, family) {
  const own = !mod.src && conf.own[family];
  if (own) return { id: own[0], w: own[1], we: 1 };
  const lv = m => m.tiers.map(t => t.l).join();
  const same = conf.like.flatMap(id => pools.find(p => p.id === id).mods).filter(m => m.t === mod.t && m.src === mod.src && squash(m.en) === squash(mod.en));
  const hit = same.find(m => lv(m) === lv(mod)) ?? same[0];
  return hit ? { id: hit.id, ...(!mod.src && hit.w != null && (lv(hit) === lv(mod) || !Array.isArray(hit.w)) ? { w: hit.w, we: 1 } : {}) } : {};
}

export async function addSpecial(pools, fetchAgain) {
  for (const { id, zh, cat, en, after } of NEW_POOLS) pools.splice(pools.findIndex(p => p.id === after) + 1, 0, { id, zh, cat, en, mods: [], bases: [] });
  const report = { bases: [], noFamily: new Set(), order: new Set(), added: {}, removed: [], derived: [], gameText: new Set(), reordered: new Set(), regular: [] };
  const pages = new Map();
  for (const p of pools) {
    if (/^(helmet|gloves|boots)-str-dex-int$/.test(p.id)) continue; // poe2db 沒有這三頁
    const list = await entries(p.id, fetchAgain);
    for (const e of list) if (FIX_ZH[e.en]) e.zh = FIX_ZH[e.en];
    pages.set(p.id, list);
    // 舊資料漏掉的基底。符鍛、符煉的版本和原版詞綴相同，原版已收就不重複列
    const have = new Set(p.bases.map(b => b.en));
    for (const b of await basesOf(p.id)) {
      if (have.has(b.en) || have.has(b.en.replace(/^Rune(forged|mastered) /, '')) || NOT_DROPPED.has(b.en)) continue;
      p.bases.push(b);
      report.bases.push(`${p.id}/${b.zh}`);
    }
    p.bases.sort((a, b) => (a.l ?? 1) - (b.l ?? 1));
  }
  for (const p of pools) {
    let list = pages.get(p.id);
    if (!list) {
      // 三屬性防具：只收同部位六種屬性組合都有的特殊詞綴
      const slot = p.id.split('-')[0];
      const six = [...pages].filter(([id]) => id.startsWith(slot + '-')).map(([, l]) => l);
      const sets = six.map(l => new Set(l.map(e => e.kind + e.t + e.en)));
      list = six[0].filter(e => sets.every(s => s.has(e.kind + e.t + e.en)));
      report.derived.push(p.id);
    }

    // 1. 既有詞綴補上互斥群組；編年史該頁沒有的褻瀆詞綴是舊資料的錯，移除
    const regular = (pages.get(p.id) ?? [...pages].filter(([id]) => id.startsWith(p.id.split('-')[0] + '-')).flatMap(([, l]) => l)).filter(e => ['normal', 'desecrated', 'perfect_essence', 'breach_minion', 'breach_caster'].includes(e.kind));
    p.mods = p.mods.filter(m => {
      const same = regular.filter(e => e.t === m.t && (squash(e.en) === squash(m.en) || e.family === ALIAS[m.id]));
      const hit = same.find(e => m.tiers.some(t => t.l === e.level)) ?? same[0];
      if (hit) { 
        if (hit.family) m.f = hit.family.split('+');
        // 原本沒有中文的，數字個數相同就用編年史的
        if (m.nt && /[\u4e00-\u9fff]/.test(hit.zh) && (shape(hit.zh).match(/#/g) ?? []).length === (m.en.match(/#/g) ?? []).length) {
          m.zh = shape(hit.zh);
          if (m.zh.split(' / ').length === m.tx?.length) m.tx = m.tx.map((t, i) => [t[0], m.zh.split(' / ')[i]]);
          delete m.nt;
        }
        gameText(m, hit, report);
        if (m.src === 'alloy') m.from = from(p, hit);
        if (m.id.startsWith('PhysicalTakenAsLightningAndGlancing') || m.id === 'WarcriesExertAnAdditionalAttack@abyss') {
          Object.assign(m, { tiers: [{ l: hit.level, v: values(hit.zh).map(range) }], zh: shape(hit.zh), en: shape(hit.en), tx: shape(hit.en).split(' / ').map((e, i) => [e, shape(hit.zh).split(' / ')[i]]) });
          delete m.nt;
        }
        return true;
      }
      if (p.id === 'tower-shield' && WRONG.includes(m.id)) { report.removed.push(m.id); return false; }
      report.noFamily.add(`${p.id}/${m.id}`);
      return true;
    });

    // 舊資料漏掉的一般與褻瀆詞綴，連同權重補上
    const missing = new Map();
    for (const e of pages.has(p.id) ? regular.filter(x => ['normal', 'desecrated'].includes(x.kind)) : []) {
      const src = e.kind === 'normal' ? undefined : 'desecrated';
      if (p.mods.some(m => m.t === e.t && m.src === src && (squash(m.en) === squash(e.en) || e.family === ALIAS[m.id]))) continue;
      const key = e.kind + e.t + shape(e.en);
      missing.set(key, [...(missing.get(key) ?? []), e]);
    }
    for (const rows of missing.values()) {
      const src = rows[0].kind === 'normal' ? undefined : 'desecrated';
      const { mod } = build(rows, words(rows[0].en) + (src ? '@abyss' : ''), src);
      if (!src) {
        delete mod.src;
        // 權重 1 是編年史的佔位值，當作未知
        const w = mod.tiers.map(t => rows.find(r => r.level === t.l).weight);
        if (w.every(x => x > 1)) mod.w = w;
      }
      delete mod.from;
      const conf = NEW_POOLS.find(c => c.id === p.id);
      if (conf) Object.assign(mod, borrow(pools, conf, mod, rows[0].family));
      p.mods.push(mod);
      report.regular.push(`${p.id}/${mod.zh}`);
    }

    // 2. 特殊來源
    const groups = new Map();
    for (const e of list) {
      if (!SRC[e.kind]) continue;
      // 梅德偉的防禦詞綴只出在對應屬性的胸甲，spawn 列的是不會出現的屬性
      if (e.kind === 'soul' && e.spawn.includes(p.id.replace('body-armour-', '').replaceAll('-', '_') + '_armour')) continue;
      if (SRC[e.kind] === 'essence') {
        // 精髓和合金：給的內容已經是某條詞綴的某一階就不重複收
        const vs = String(values(e.zh).map(range)), en = String(values(e.en).map(range));
        const known = p.mods.find(m => m.t === e.t && squash(m.en) === squash(e.en) && m.tiers.some(t => { const k = String(t.v); return k === vs || k === en || e.kind === 'essence'; }));
        if (known) {
          // 精髓給的同一條，中文用字可能不同，也要認得
          const parts = shape(e.zh).split(' / ');
          if (known.tx?.length === parts.length) known.tx.forEach((t, i) => { if (!t.includes(parts[i])) t.push(parts[i]); });
          continue;
        }
      }
      const key = [e.kind, e.t, e.alloy, shape(e.en), from(p, e).replace(/^.*(?:精髓|合金).*$/, '')].join('|');
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
    for (const rows of groups.values()) {
      const e = rows[0], src = e.alloy ? 'alloy' : SRC[e.kind];
      // id 要在改版重抓後保持不變，所以用詞綴文字組成，不用流水號
      const tail = RUNES.includes(e.kind) ? e.kind : src;
      let id = `${words(e.en) || e.family}@${tail}`;
      for (let n = 2; p.mods.some(m => m.id === id); n++) id = `${words(e.en) || e.family}${n}@${tail}`;
      const { mod, order } = build(rows, id, src, [...new Set(rows.map(r => from(p, r)))].join('、'));
      if (!order) report.order.add(`${mod.en}  →  ${mod.zh}`);
      (report.added[src] ??= new Set()).add(mod.t + mod.en);
      p.mods.push(mod);
    }
  }
  // 各階標示的精髓名稱補上官方中文，格式和 from 相同：「中文 English」
  const zhOf = new Map([...pages.values()].flat().filter(e => e.itemEn && /[\u4e00-\u9fff]/.test(e.item)).map(e => [e.itemEn, e.item]));
  for (const p of pools) for (const m of p.mods) for (const t of m.tiers) if (t.e) t.e = t.e.map(n => (zhOf.has(n) ? `${zhOf.get(n)} ${n}` : n));
  return report;
}
