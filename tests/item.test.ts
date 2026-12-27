import { describe, expect, it } from 'vitest';
import { falls, meets, tierName, fill, parseItem, rows, type ModDef } from '../src/core';
import { pools, recipes } from './data';

const mid = (r: string) => r.split('–')[0]!;
const zhItem = (name: string, body = '', rarity = '普通') => `稀有度: ${rarity}\n${name}\n--------\n物品等級: 82\n${body}`;

describe('基底辨識', () => {
  const all = pools.flatMap(p => p.bases.map(b => ({ p, b })));
  it('每個基底都有中文名', () => expect(all.filter(x => !x.b.zh)).toEqual([]));
  // 不同類別有同名的基底（詛咒之刃有匕首和雙手劍），遊戲文字靠物品種類分辨
  it.each(['zh', 'en'] as const)('全部基底都能用 %s 名稱認出', lang => {
    const wrong = all.flatMap(({ p, b }) => {
      const got = parseItem(zhItem(b[lang]!), pools);
      const same = pools.find(x => x.id === got?.pool)?.bases.find(x => x.en === got?.base)?.[lang] === b[lang];
      return same ? [] : [`${p.id}/${b.en}/${b.zh} → ${got?.pool}/${got?.base}`];
    });
    expect(wrong).toEqual([]);
  });
  it('魔法物品的名稱前後有詞綴名', () => {
    expect(parseItem('物品種類: 法杖\n稀有度: 魔法\n燃燒的 單挑法杖 之技巧\n--------\n物品等級: 81', pools)).toMatchObject({ pool: 'wand', base: 'Dueling Wand', ilvl: 81, rarity: 'magic' });
    expect(parseItem('Item Class: Wands\r\nRarity: Magic\r\nBlazing Dueling Wand of Skill\r\n--------\r\nItem Level: 80', pools)).toMatchObject({ pool: 'wand', base: 'Dueling Wand', ilvl: 80 });
  });
  it('稀有物品以第二行的基底為準', () => {
    expect(parseItem('Item Class: Staves\nRarity: Rare\nDueling Wand Song\nChiming Staff\n--------\nItem Level: 80', pools)).toMatchObject({ pool: 'staff', base: 'Chiming Staff' });
  });
  it('基底認不出時退回物品種類，防具看防禦值', () => {
    expect(parseItem('Item Class: Helmets\nRarity: Normal\nBrand New Hat\n--------\nEvasion Rating: 100\nEnergy Shield: 30\n--------\nItem Level: 70', pools)).toMatchObject({ pool: 'helmet-dex-int', base: undefined });
    expect(parseItem('物品種類: 頭部\n稀有度: 普通\n新帽子\n--------\n護甲值: 100\n--------\n物品等級: 70', pools)?.pool).toBe('helmet-str');
  });
  it('同名基底依物品種類分辨', () => {
    expect(parseItem('物品種類: 雙手劍\n稀有度: 稀有\n某某\n詛咒之刃\n--------\n物品等級: 80', pools)).toMatchObject({ pool: 'two-hand-sword', base: 'Cursed Blade' });
    expect(parseItem('物品種類: 匕首\n稀有度: 稀有\n某某\n詛咒之刃\n--------\n物品等級: 80', pools)).toMatchObject({ pool: 'dagger', base: 'Hexed Blade' });
  });
  it('陷阱認得出類別、基底和詞綴', () => {
    const got = parseItem('物品種類: 陷阱\n稀有度: 稀有\n魔暴 儀器\n致命陷阱\n--------\n物理傷害: 36-67\n--------\n物品等級: 80\n--------\n賦予技能: 破片陷阱\n--------\n附加85至125冰冷傷害\n+60命中值\n+32點智慧\n以7.21%物理傷害偷取魔力\n增加15%照亮範圍', pools)!;
    expect(got).toMatchObject({ pool: 'trap', base: 'Lethal Trap', rarity: 'rare' });
    expect(got.mods.map(m => m.id)).toEqual(expect.arrayContaining(['LocalColdDamage', 'Intelligence', 'ManaLeechLocalPermyriad']));
  });
  it('認不出的裝備留下讀到的類別和基底', () => {
    expect(parseItem('物品種類: 珠寶\n稀有度: 稀有\n某某 某\n翡翠\n--------\n物品等級: 80', pools)).toMatchObject({ className: '珠寶', typeLine: '翡翠', rarity: 'rare', mods: [] });
    expect(parseItem('物品種類: 珠寶\n稀有度: 稀有\n某某 某\n翡翠\n--------\n物品等級: 80', pools)?.pool).toBeUndefined();
  });
  it('一般文字和通貨不算裝備', () => {
    expect(parseItem('我想做單挑法杖 物品等級: 82', pools)).toBeNull();
    expect(parseItem('', pools)).toBeNull();
    expect(parseItem('物品種類: 可堆疊通貨\n稀有度: 通貨\n崇高石\n--------', pools)?.pool).toBeUndefined();
  });
  it('讀得出已汙染', () => expect(parseItem(zhItem('單挑法杖', '--------\n已汙染'), pools)?.corrupted).toBe(true));
});

describe('詞綴辨識', () => {
  const advanced = (m: ModDef, lang: 0 | 1) => {
    const side = lang ? (m.t === 'p' ? '前綴' : '後綴') : m.t === 'p' ? 'Prefix Modifier' : 'Suffix Modifier';
    let i = 0;
    const lines = m.tx!.map(t => t[lang]!.replace(/#/g, () => { const r = m.tiers[0]!.v[i++]!; return `${mid(r)}(${r.replace('–', '-')})`; }));
    return `--------\n{ ${side} "X" (Tier: 1) — Damage }\n${lines.join('\n')}`;
  };
  it.each([[0, '英文'], [1, '中文']] as const)('進階複製能對回原詞綴（%s %s）', (lang, _name) => {
    const wrong = pools.flatMap(p => p.mods.filter(m => m.tx?.every(t => t[lang]) && m.t !== 'x').flatMap(m => {
      const got = parseItem(zhItem(p.bases[0]!.zh!, advanced(m, lang), '魔法'), pools)!.mods[0];
      // 文字完全相同的詞綴（例如褻瀆版與一般版）無法區分，只要求文字一致
      const same = got?.id === m.id || [p.mods.find(x => x.id === got?.id)?.en, m.en].map(e => e?.replace(/[#\d]+/g, '')).every((e, _, a) => e === a[0]);
      return same ? [] : [`${p.id}/${m.id} → ${got?.id} ${got?.text}`];
    }));
    expect(wrong).toEqual([]);
  });
  it('遊戲文字的移動速度對得到，並扣掉它再算其他機率', () => {
    const got = parseItem('物品種類: 鞋子\n稀有度: 魔法\n獵豹的 術士護腿\n--------\n護甲: 60\n能量護盾: 20\n--------\n物品等級: 82\n--------\n{ 前綴 "獵豹的" (階級: 2) — 速度 }\n增加30%移動速度', pools)!;
    expect(got).toMatchObject({ pool: 'boots-str-int', mods: [{ side: 'p', id: 'MovementVelocity', tier: 2 }] });
    const p = pools.find(x => x.id === got.pool)!, r = recipes.find(x => x.id === 'top-boots-str-int')!;
    const list = rows(p, 'p', r, { ilvl: 82, base: got.base ?? '', present: got.mods });
    expect(list[0]).toMatchObject({ rank: 1, present: { tier: 2 }, chance: null, entry: { minTier: 2 } });
    expect(list.reduce((s, x) => s + (x.chance ?? 0), 0)).toBeCloseTo(1);
  });
  it('同一類裝備沒有重複的詞綴 id', () => {
    for (const p of pools) expect(new Set(p.mods.map(m => m.id)).size, p.id).toBe(p.mods.length);
  });
  it('一般詞綴都有中文可以比對遊戲文字', () => {
    const bad = pools.flatMap(p => p.mods.filter(m => !m.src && !m.nt && !m.tx!.every(t => t[1])).map(m => `${p.id}/${m.id}`));
    expect(bad).toEqual([]);
  });
  it('回報前後綴與階級，混合詞綴不會被當成單一詞綴', () => {
    const got = parseItem('Item Class: Wands\nRarity: Rare\nDoom Song\nDueling Wand\n--------\nItem Level: 82\n--------\n{ Prefix Modifier "A" (Tier: 1) — Damage }\n55(52-57)% more Spell Damage\n(More is multiplicative)\n{ Suffix Modifier "B" (Tier: 1) — Speed }\nUnknown line', pools)!;
    expect(got.detailed).toBe(true);
    expect(got.mods).toEqual([
      { side: 'p', text: '55(52-57)% more Spell Damage', id: 'WandMoreSpellDamage', tier: 1 },
      { side: 's', text: 'Unknown line', id: undefined, tier: undefined },
    ]);
  });
  it('一般複製只收唯一結果，並忽略固定詞綴', () => {
    const got = parseItem('Item Class: Wands\nRarity: Magic\nDueling Wand\n--------\nItem Level: 82\n--------\n55% more Spell Damage\n30% increased Cast Speed (implicit)', pools)!;
    expect(got.detailed).toBe(false);
    expect(got.mods.map(m => m.id)).toEqual(['WandMoreSpellDamage']);
  });
  it('汙染附魔歸在附魔，不當成後綴', () => {
    const got = parseItem('Item Class: Wands\nRarity: Magic\nDueling Wand\n--------\nItem Level: 82\n--------\n25% increased Spell Damage (enchant)\n--------\nCorrupted', pools)!;
    expect(got.mods).toMatchObject([{ side: 'x', tier: 1 }]);
    expect(got.corrupted).toBe(true);
  });
  it('顯示文字的每個 # 都有數值可填', () => {
    const bad = pools.flatMap(p => p.mods.filter(m => m.tiers.some(t => fill(m.zh, t.v).includes('#'))).map(m => `${m.id}: ${m.zh}`));
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe('相鄰階級的數值重疊', () => {
  const quiver = (body: string) => parseItem(`物品種類: 箭袋\n稀有度: 稀有\n某 某\n--------\n物品等級: 80\n--------\n${body}`, pools)!;
  it('進階複製依範圍判斷：攻擊附加 12(10-15) 至 25(18-26) 是 T2', () => {
    expect(quiver('{ 前綴 "甲" (階級: 2) — 傷害 }\n攻擊附加12(10-15)至25(18-26)物理傷害').mods).toMatchObject([{ id: 'PhysicalDamage', tier: 2 }]);
    // 標示的階級方向不同時仍以範圍為準
    expect(quiver('{ 前綴 "甲" (階級: 8) — 傷害 }\n攻擊附加12(10-15)至25(18-26)物理傷害').mods[0]!.tier).toBe(2);
    // 沒有範圍但有標示的階級
    expect(quiver('{ 前綴 "甲" (階級: 2) — 傷害 }\n攻擊附加12至25物理傷害').mods[0]!.tier).toBe(2);
  });
  it('一般複製分不出時列出可能的階級，不當成確定', () => {
    const [m] = quiver('攻擊附加12至25物理傷害').mods;
    expect(m).toMatchObject({ id: 'PhysicalDamage', tiers: [1, 2] });
    expect(m!.tier).toBeUndefined();
    expect([tierName(m!), meets(m!, 1), falls(m!, 1), meets(m!, 2)]).toEqual(['T1–T2', false, false, true]);
    expect(quiver('攻擊附加18至30物理傷害').mods[0]).toMatchObject({ tier: 1 });
  });
  it('全部類別的每一階：中英文進階複製都認得出正確的階級', () => {
    let n = 0;
    const wrong: string[] = [];
    for (const p of pools) for (const m of p.mods) {
      if (m.t === 'x' || m.src || !m.tx) continue;
      m.tiers.forEach((t, i) => {
        // 不寫階級，只靠範圍；取下限當數值，最容易和下一階重疊
        for (const k of [0, 1]) {
          if (!m.tx!.every(x => x[k])) continue;
          let at = 0;
          const body = m.tx!.map(x => x[k]!.replace(/#/g, () => { const v = t.v[at++] ?? '#', [a, b] = v.split('–'); return b ? `${a}(${a}-${b})` : v; })).join('\n');
          const got = parseItem(`Item Class: ${p.en}\nRarity: Rare\nX\n${p.bases[0]!.en}\n--------\nItem Level: 100\n--------\n{ ${m.t === 'p' ? 'Prefix' : 'Suffix'} Modifier "X" }\n${body}`, pools)!;
          n++;
          if (got.pool === p.id && got.mods[0]?.tier !== i + 1) wrong.push(`${p.id}/${m.id} T${i + 1} ${JSON.stringify(got.mods[0])}`);
        }
      });
    }
    expect(n).toBeGreaterThan(5000);
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});

describe('遊戲實際的繁中寫法', () => {
  const staff = '種類: 長杖\n稀有度: 中\n鳴響長杖\n--------\n需求: 等級 25, 46 智慧\n--------\n物品等級: 80\n--------\n賦予技能: 等級 18 咒符之力';
  it('讀得到白裝長杖，賦予技能不會當成詞綴', () => {
    expect(parseItem(staff, pools)).toMatchObject({ pool: 'staff', base: 'Chiming Staff', rarity: 'normal', ilvl: 80, mods: [] });
  });
  it('每個類別的每個基底，白裝都讀得到', () => {
    const wrong: string[] = [];
    let n = 0;
    for (const p of pools) for (const b of p.bases) {
      const cls = p.zh.replace(/（.*/, '');
      // 有些胸甲不同防禦值卻同名，遊戲文字靠防禦值分辨
      const defence = [['str', '護甲'], ['dex', '閃避'], ['int', '能量護盾']].filter(([k]) => p.id.split('-').includes(k!)).map(([, name]) => `${name}: 50\n`).join('');
      for (const [c, r] of [['種類', '中'], ['物品種類', '普通'], ['種類', '沒見過的寫法']]) {
        const got = parseItem(`${c}: ${cls}\n稀有度: ${r}\n${b.zh}\n--------\n${defence}需求: 等級 25\n--------\n物品等級: 80\n--------\n賦予技能: 等級 18 某技能`, pools);
        n++;
        if (got?.pool !== p.id || got.mods.length) wrong.push(`${c} ${r} ${p.id} ${b.zh} → ${got?.pool}`);
      }
    }
    expect(n).toBeGreaterThan(3000);
    expect(wrong).toEqual([]);
  });
  it('開頭寫法沒見過時仍當成物品；通貨和一般文字不處理', () => {
    expect(parseItem(staff.replace('種類:', '分類:'), pools)?.pool).toBe('staff');
    expect(parseItem('種類: 可堆疊通貨\n稀有度: 通貨\n崇高石\n--------\n堆疊數量: 1/20', pools)).toMatchObject({ mods: [] });
    expect(parseItem('種類: 可堆疊通貨\n稀有度: 通貨\n崇高石\n--------\n堆疊數量: 1/20', pools)?.ilvl).toBeUndefined();
    expect(parseItem('今天的物品等級: 80 很高', pools)).toBeNull();
  });
});
