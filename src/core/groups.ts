// 把相似或互斥的詞綴併成一大項。要特殊方式取得的不和一般詞綴併在一起，只和同一種取得方式的併。
// 互斥依遊戲的詞綴群組（f）判斷；相似是人工歸類。
import { getLang, tr } from './i18n';
import type { ModDef, Pool, Side, SourceKind } from './types';

export const SOURCE: Record<SourceKind, string> = {
  desecrated: '褻瀆', essence: '精髓', alloy: '合金', bloodmark: '鮮血標記', rune: '特殊符文', genesis: '創生之樹', otherworldly: '異界', corrupted: '汙染', sacrifice: '奉獻寶珠',
};

/** 標籤用的短名 */
export const SOURCE_TAG: Record<SourceKind, string> = { ...SOURCE, bloodmark: '鮮血', rune: '符文' };

/** exclusive：同一件只能有一條；similar：可以並存；mixed：部分只能擇一 */
export type GroupKind = 'single' | 'exclusive' | 'similar' | 'mixed';
/** 玩家預設詞綴都能並存，所以只標互斥 */
export const KIND: Record<GroupKind, string> = { single: '', exclusive: '互斥，只能擇一', similar: '', mixed: '部分互斥' };

export interface ModGroup { key: string; zh: string; /** 不是由對照表翻譯的英文名稱 */ en?: string; kind: GroupKind; mods: ModDef[]; /** 整項都要用這種特殊方式取得 */ special?: SourceKind }

// 性質相似的詞綴；順序先者優先。
const SIMILAR: [string, RegExp][] = [
  ['生命', /^(?:IncreasedLife$|MaximumLifeIncreasePercent$|IncreasedMaximumLife@|ToMaximumLife@)/],
  ['魔力', /^(?:IncreasedMana$|MaximumManaIncreasePercent$|IncreasedMaximumMana@)/],
  ['精魂', /^(?:BaseSpirit|LocalIncreasedSpirit)/],
  ['更多法術傷害', /MoreSpellDamage/],
  ['元素穿透', /Penetrat.*Resist|^Local.*Penetration/],
  ['元素抗性', /^(?:Fire|Cold|Lightning|All)Resistances?$/],
  ['元素與混沌雙抗', /^(?:Fire|Cold|Lightning)AndChaosDamageResistance@/],
  ['抗性上限', /^Maximum(?:Fire|Cold|Lightning|Chaos|Elemental)?(?:Resist|Resistance|Resistances)(?:@|$)/],
  ['能力值', /^(?:Strength|Dexterity|Intelligence|AllAttributes)(?:And|@|$)|StrengthDexterityOrIntelligence@/],
  ['物理傷害', /^(?:PhysicalDamage$|LocalPhysicalDamage(?:Percent)?$|LocalIncreasedPhysicalDamage)/],
  ['附加元素傷害', /^(?:Local)?(?:Fire|Cold|Lightning)Damage$/],
  ['元素與混沌傷害', /^(?:(?:Fire|Cold|Lightning)DamagePercentage|IncreasedChaosDamage)$/],
  ['友方附加傷害', /^AlliesInPresenceAdded/],
  ['友方暴擊', /^AlliesInPresenceCritical/],
  ['友方速度', /^AlliesInPresenceIncreased(?:Attack|Cast)Speed$/],
  ['額外傷害', /^(?:DamageGainedAs|DamageasExtra|Gain(?:OfDamageAsExtra|OfPhysicalDamageAsExtra)|SpellsGainOfDamageAsExtra)/],
  ['召喚物暴擊', /^MinionCriticalStrike/],
  ['暴擊', /CriticalStrike(?:Chance|Multiplier)(?:$|Increase)|^ProjectileCritical|^CriticalStrikeMultiplier@|^IncreasedCriticalDamageBonus@/],
  ['防禦', /^(?:Local(?:Base|Increased)?(?:Armour|Evasion|EnergyShield|PhysicalDamageReduction)(?!.*Block)|EnergyShield$|EvasionRating$|PhysicalDamageReductionRating$|Global(?:EnergyShield|EvasionRating|PhysicalDamageReductionRating)Percent|IncreasedArmourEvasionAndEnergyShield@|IncreasedGlobalArmour)/],
  ['生命與魔力偷取', /^(?:Life|Mana)Leech/],
  ['擊中與擊殺回復', /^(?:Life|Mana)Gain/],
  ['符文保護', /^(?:Increased(?:Maximum)?|ToMaximum|Recover)RunicWard/],
  ['藥劑與護符充能', /Charges(?:Gained|Used)$|ChargeGeneration/],
  ['元素異常狀態', /^(?:FreezeDamageIncrease|IgniteChanceIncrease|ShockChanceIncrease|DamagingAilmentEffect)$/],
  ['照亮範圍', /LightRadius/],
  ['額外能量球', /^Additional(?:Endurance|Frenzy|Power)ChargeChance/],
  ['受到的傷害補償', /TakenRecoupedAs|^DamageTakenGainedAsLife|^PercentDamageGoesToMana|TakenGoesTo/],
];
const FAMILY: Record<string, string> = {
  IncreaseSocketedGemLevel: '技能等級', WeaponCasterDamagePrefix: '更多法術傷害', IncreasedMana: '魔力', IncreasedLife: '生命', IncreasedCastSpeed: '施法速度', IncreasedAttackSpeed: '攻擊速度',
  ArmourBreak: '護甲破壞', HinderedEnemyTakeIncreasedDamage: '阻礙的敵人承受更多傷害', AdditionalShadeLimit: '幽影上限', MaximumDarkness: '黑暗上限', ManaCostEfficiency: '消耗效用', FissureChance: '額外裂縫', AftershockChance: '餘震',
  SpellsFire2AdditionalProjectileChance: '法術額外投射物', RecoverResourceOnExpendingCombo: '消耗連擊時恢復', CrossbowReloadSpeed: '裝填速度', ReducedAilmentDuration: '異常狀態持續時間', DodgeRoll: '閃避翻滾',
  ProjectileDamage: '投射物傷害', ParriedDebuff: '招架', ElementalAilmentEffect: '消耗能量球後的異常狀態', RemnantPickupRadius: '痕跡撿拾範圍', BeltFlaskRecoveryRate: '藥劑恢復率', Thorns: '荊棘', ManaRegeneration: '魔力回復',
  MovementVelocity: '移動速度', ExposureEffect: '曝曬效果', IncreasedAccuracy: '命中值', EssenceAbyss: '深淵領主印記', MaximumRage: '最大盛怒',
};

/** 去掉數值的短名稱 */
const bare = (zh: string) => zh.replace(/^(?:增加|減少)(?=#)/, '').replace(/#(?:至#)?%?/g, '').replace(/^\+|\(\)|\s+/g, '').replace(/\+(?=點|\/|$)/g, '').replace(/^(?:[的個至點]|\d+%?)/, '');

const bareEn = (en: string) => { const s = en.replace(/\(\)/g, '').replace(/[+-]?#(?: to #)?%?/g, '').replace(/\s+/g, ' ').trim().replace(/^(?:(?:increased|reduced|additional|to|of|chance to) )+/i, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
/** 介面語言的大項名稱。short 是清單用的短名；取得方式另有標籤，不必重複 */
export function groupName(g: ModGroup, short = false): string {
  if (getLang() !== 'zh-Hant') return g.en ?? tr(g.zh);
  return short ? g.zh.replace(/^最大(?=生命|魔力)/, '').replace(/^符文：/, '') : g.zh;
}
const modName = (m: ModDef) => (getLang() === 'zh-Hant' ? bare(m.zh) : bareEn(m.en));

/** 鮮血標記一件只能有一個；符文和奉獻寶珠要用特定的那一個，所以依物品分。其他來源回傳 undefined，依性質分。 */
function sourceName(m: ModDef): string | undefined {
  if (m.src === 'bloodmark') return '鮮血標記';
  if (m.src === 'rune') return '符文：' + m.from!.split(' ')[0];
  if (m.src === 'corrupted') return '汙染附魔';
  if (m.src === 'sacrifice') return m.from!.split(' ')[0];
  return undefined;
}

/** 攻速和施法速度共用群組的部位，名稱兩個都要寫 */
const speed = (b: ModDef[]) => (['AttackSpeed', 'CastSpeed'].every(k => b.some(m => m.id.includes(k))) ? '攻擊或施法速度' : undefined);

const clash = (a: ModDef, b: ModDef) => (a.src === 'bloodmark' && b.src === 'bloodmark') || !!a.f?.some(x => b.f?.includes(x));
/** 兩條詞綴不能同時出現在一件裝備上 */
export const exclusive = (a: ModDef, b: ModDef) => a.id !== b.id && a.t !== 'x' && b.t !== 'x' && clash(a, b);

const cache = new WeakMap<Pool, Partial<Record<Side, ModGroup[]>>>();

export function groups(pool: Pool, side: Side): ModGroup[] {
  const hit = cache.get(pool)?.[side];
  if (hit) return hit;
  const mods = pool.mods.filter(m => m.t === side);

  const merged = new Map<string, { zh?: string; mods: ModDef[]; special?: SourceKind }>();
  const put = (key: string, zh: string | undefined, list: ModDef[]) => {
    const src = list[0]!.src, id = src ? `${src}:${key}` : key, g = merged.get(id);
    if (g) g.mods.push(...list); else merged.set(id, { zh, mods: list, ...(src && side !== 'x' && { special: src }) });
  };
  // 先把取得方式相同又互斥的連在一起，再決定每一塊歸哪一大項
  const blocks: ModDef[][] = [];
  for (const m of mods) {
    const name = sourceName(m);
    if (name) { put(name, name, [m]); continue; }
    const linked = blocks.filter(b => b[0]!.src === m.src && b.some(x => clash(x, m)));
    for (const b of linked) blocks.splice(blocks.indexOf(b), 1);
    blocks.push([...linked.flat(), m]);
  }
  for (const b of blocks) {
    const named = b.map(m => SIMILAR.find(([, re]) => re.test(m.id))?.[0]).find(Boolean);
    put(named ?? b[0]!.f?.[0] ?? b[0]!.id, named ?? (b.length > 1 ? speed(b) ?? b[0]!.f?.map(f => FAMILY[f]).find(Boolean) : undefined), b);
  }
  const order = new Map(mods.map((m, i) => [m, i]));
  const out = [...merged].map(([key, g]): ModGroup => {
    const list = g.mods.sort((a, b) => order.get(a)! - order.get(b)!);
    const pairs = list.flatMap((a, i) => list.slice(i + 1).map(b => clash(a, b)));
    const kind: GroupKind = !pairs.length ? 'single' : side === 'x' ? 'similar' : pairs.every(Boolean) ? 'exclusive' : pairs.some(Boolean) ? 'mixed' : 'similar';
    const rune = list[0]!.src === 'rune' && list[0]!.from!.replace(/^\S+ /, '');
    return { key, zh: g.zh ?? bare(list[0]!.zh), ...(rune ? { en: rune } : !g.zh && { en: bareEn(list[0]!.en) }), kind, mods: list, ...(g.special && { special: g.special }) };
  }).sort((a, b) => order.get(a.mods[0]!)! - order.get(b.mods[0]!)!);
  cache.set(pool, { ...cache.get(pool), [side]: out });
  return out;
}

export interface Rivals { /** 全部互斥對象 */ all: string[]; /** 大項標題看不出來、要在詞綴旁邊寫明的 */ inline: string[] }
const rivalCache = new WeakMap<Pool, Map<string, Rivals>>(); // 鍵值含語言

/** 這條詞綴和哪些互斥。整個大項都互斥時只寫大項名稱。 */
export function rivals(pool: Pool, m: ModDef): Rivals {
  let known = rivalCache.get(pool);
  if (!known) rivalCache.set(pool, known = new Map());
  const key = `${getLang()}:${m.id}`, hit = known.get(key);
  if (hit) return hit;
  const out: Rivals = { all: [], inline: [] };
  for (const side of ['p', 's'] as const) for (const g of groups(pool, side)) {
    const list = g.mods.filter(x => exclusive(x, m));
    if (!list.length) continue;
    const own = g.mods.includes(m);
    // 對象和自己同名時（例如前後綴都有的深淵領主印記）才看得出是另一條
    const tag = (x: ModGroup, t: string) => { const list = [t !== m.t && tr(t === 'p' ? '前綴' : '後綴'), !own && x.special && tr(SOURCE[x.special])].filter(Boolean); return list.length ? tr('（{odds}）', { odds: list.join('・') }) : ''; };
    const names = !own && !g.special && list.length > 1 && list.length === g.mods.length ? [groupName(g)] : [...new Set(list.map(x => modName(x) + tag(g, side)))];
    out.all.push(...names);
    // 一般詞綴和特殊詞綴互斥時，寫在特殊詞綴那邊就好
    if (own ? g.kind === 'mixed' : m.src) out.inline.push(...names);
  }
  known.set(key, out);
  return out;
}
