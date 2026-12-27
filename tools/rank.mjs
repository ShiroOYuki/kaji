// 產生 data/recipes.json 的通用排序（top-*），並把指定流派的配方補到前十大項。用法：npm run rank
// 排序是人工判斷，依據寫在 BASIS；沒有任何一條是詞綴使用率統計。
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const TOP = 10;
const out = new URL('.cache/core.mjs', import.meta.url);
await build({ entryPoints: [fileURLToPath(new URL('src/core/index.ts', root))], outfile: fileURLToPath(out), bundle: true, format: 'esm', logLevel: 'error' });
const { groups } = await import(out.href);
const pools = JSON.parse(readFileSync(new URL('data/mods.json', root), 'utf8'));
const old = JSON.parse(readFileSync(new URL('data/recipes.json', root), 'utf8')).recipes;

const M = 'https://mobalytics.gg/poe-2/guides/';
const NINJA = 'https://poe.ninja/poe2/builds/conquerorsofwraeclast';
const GEAR = [M + 'pro-guide-to-gearing-pricing-and-making-mirrors', M + 'league-start-gearing-guide'];
const CRIT = '暴擊流，在 poe.ninja 占少數';

// 每一項是 [id 的 regex 或 id, 備註]；陣列代表同一大項裡依序列出
const RES = [['FireResistance'], ['ColdResistance'], ['LightningResistance']];
const CHAOS = [['ChaosResistance']];
const DUAL = [['FireAndChaosDamageResistance@abyss'], ['ColdAndChaosDamageResistance@abyss'], ['LightningAndChaosDamageResistance@abyss']];
const ATTR = [['Strength', '補需求'], ['Dexterity', '補需求'], ['Intelligence', '補需求']];
const blood = (...ids) => ids.map(i => (Array.isArray(i) ? i : [i]));
const one = (id, note) => [[id, note]];

// --- 武器
const PHYS = [['LocalPhysicalDamagePercent'], ['LocalPhysicalDamage'], ['LocalIncreasedPhysicalDamagePercentAndAccuracyRating']];
const ELE = [['LocalLightningDamage', '元素流'], ['LocalColdDamage', '元素流'], ['LocalFireDamage', '元素流']];
const EXTRA = [['GainOfDamageAsExtraPhysicalDamage@essence'], ['GainOfDamageAsExtraFireDamage@essence'], ['GainOfDamageAsExtraColdDamage@essence'], ['GainOfDamageAsExtraLightningDamage@essence']];
const PEN = [['LocalFirePenetration@abyss', '元素流'], ['LocalColdPenetration@abyss', '元素流'], ['LocalLightningPenetration@abyss', '元素流']];
const LEVEL = [[/^GlobalIncreaseMeleeSkillGemLevel(Weapon)?$/, '近戰'], [/^GlobalIncreaseProjectileSkillGemLevelWeapon$/, '投射物'], [/^ToLevelOfAllAttackSkills@essence$/]];
const WCRIT = [['LocalCriticalStrikeChance', CRIT], ['LocalCriticalStrikeMultiplier', CRIT]];
const SPEED = [['LocalIncreasedAttackSpeed']];
const LEECH = [['LifeLeechLocalPermyriad'], ['ManaLeechLocalPermyriad']];
const RUNE = [[/@destruction$/]];
const BLOODW = [[/@bloodmark$/]];
const martial = {
  p: [PHYS, ELE, EXTRA, one('IncreasedWeaponElementalDamagePercent', '元素流'), PEN, RUNE, one('LocalAccuracyRating', '命中不足時')],
  s: [LEVEL, SPEED, WCRIT, LEECH, BLOODW, one('IncreasedEffectOfSocketedAugmentItems@alloy'), one(/^LocalStunDamageIncrease$/), one(/^DamagingAilmentEffect$/, '流血、中毒流'), ATTR, one('LifeGainPerTargetLocal')],
};
const trap = {
  p: [PHYS, ELE, one('IncreasedWeaponElementalDamagePercent', '元素流'), EXTRA, [['SkillsWhichThrowTrapsHaveCooldownUses@abyss']], one('TrapsHaveSurpassingChanceToRearm@abyss'), PEN, one('ImpaleEffect@abyss', '穿刺流'), RUNE, one('LocalAccuracyRating', '命中不足時')],
  s: [[['GlobalIncreaseTrapSkillGemLevelWeapon'], ['ToLevelOfAllAttackSkills@essence']], [['LocalCriticalStrikeChance'], ['LocalCriticalStrikeMultiplier']], one('LocalIncreasedAttackSpeed', '投擲更快'), [['TrapCooldownRecoveryWeapon'], ['IncreasedCooldownRecoveryRateForThrowingTraps@abyss']], [['TrapGlobalLimit'], ['ToTrapLimit@abyss']], one('IncreasedEffectOfSocketedAugmentItems@alloy'), BLOODW, LEECH, RUNE, ATTR],
};
const ranged = extra => ({ p: martial.p, s: [LEVEL, SPEED, extra, WCRIT, ...martial.s.slice(3)] });
const spell = kind => ({
  p: [
    [['GlobalIncreaseSpellSkillGemLevelWeapon', '全法術通用'], [/^GlobalIncrease(Cold|Fire|Lightning|Chaos|Physical)SpellSkillGemLevelWeapon$/, '單一屬性流']],
    [[kind + 'MoreSpellDamage'], [kind + 'MoreSpellDamageManaHybrid']],
    [['DamageGainedAsCold'], ['DamageGainedAsFire'], ['DamageGainedAsLightning']],
    [['IncreasedMana'], ['ManaSpellLevelHybrid@alloy']], one(/^BaseSpirit/), RUNE, one('MaximumElementalInfusion@abyss'), one('CasterElementalDamagePercent@abyss'), one('DamageOverTime@abyss', '持續傷害流'),
  ],
  s: [
    [['IncreasedCastSpeed'], ['CastSpeedDamageAsExtraColdHybrid@alloy', '冰系最好']],
    [['SpellCriticalStrikeChance', CRIT], ['SpellCriticalStrikeMultiplier', CRIT]], one('ManaRegeneration'), one('SpellChanceToFireTwoAdditionalProjectiles', '投射物法術'),
    one('MaximumElementalInfusion'), [['FreezeDamageIncrease', '冰系'], ['IgniteChanceIncrease', '火系'], ['ShockChanceIncrease', '電系']], BLOODW, one('ElementalExposureEffect'), one('CurseEffectiveness', '詛咒流'), one('WitheredEffect', '混沌流'),
  ],
});

// --- 防具
const DEF = {
  str: 'LocalPhysicalDamageReductionRatingPercent LocalPhysicalDamageReductionRating Armour', dex: 'LocalEvasionRatingIncreasePercent LocalEvasionRating Evasion', int: 'LocalEnergyShieldPercent LocalEnergyShield EnergyShield',
  'str-dex': 'LocalArmourAndEvasion LocalBaseArmourAndEvasionRating ArmourAndEvasion', 'str-int': 'LocalArmourAndEnergyShield LocalBaseArmourAndEnergyShield ArmourAndEnergyShield', 'dex-int': 'LocalEvasionAndEnergyShield LocalBaseEvasionRatingAndEnergyShield EvasionAndEnergyShield',
  'str-dex-int': 'LocalArmourAndEvasionAndEnergyShield LocalBaseArmourAndEnergyShield -',
};
function defence(attr) {
  const [pct, flat, name] = DEF[attr].split(' ');
  const def = [[pct], [flat], [new RegExp(`^LocalIncreased${name}And(Base|Life|Mana)$`)], [new RegExp(`^Local${name}AndStunThreshold$`)]];
  const arch = [];
  if (attr.includes('int')) arch.push(one('EnergyShieldRegeneration', '能量護盾流'));
  if (attr.includes('dex')) arch.push(one('EvasionAppliesToDeflection', '閃避流'));
  if (attr.includes('str')) arch.push(one('ArmourAppliesToElementalDamage', '護甲流'));
  return { def, arch };
}
const LIFE = [['IncreasedLife'], [/^IncreasedMaximumLife@(essence|soul)$/]];
const MANA = [['IncreasedMana']];
const RARE = one('ItemFoundRarityIncrease', '打寶用');
const RUNEP = r => [[new RegExp('@' + r + '$')]];
const WARD = one(/^IncreasedRunicWard@alloy$/);
const slot = {
  'body-armour': ({ def, arch }) => ({
    p: [def, LIFE, one('BaseSpirit', '召喚或需要精魂的流派可排第一'), RUNEP('soul'), WARD, one('OfPhysicalDamageFromHitsTakenAsChaosDamage@essence'), one('ThornsPhysicalDamage', '荊棘流')],
    s: [RES, CHAOS, DUAL, blood(['GrantsSkillHeartOfIce@bloodmark', '冰系常用'], 'GainOfMaximumLifeAsExtraMaximumEnergyShield@bloodmark', 'OfElementalDamageTakenRecoupedAsLife@bloodmark', 'OfEvasionRatingAlsoGrantsElementalDamageReduction@bloodmark', 'CorruptedBloodCannotBeInflictedOnYou@bloodmark', 'GrantsSkillWitheringPresence@bloodmark', 'ReducedArmourBreakTaken@bloodmark'), ...arch, one('HitsAgainstYouHaveReducedCriticalDamageBonus@essence'), one('SpiritReservationEfficiency@abyss'), ATTR, one('LifeRegeneration'), RUNEP('soul')],
  }),
  helmet: ({ def, arch }) => ({
    p: [def, LIFE, one('ItemFoundRarityIncreasePrefix', '打寶用'), MANA, WARD, RUNEP('berserking'), one('IncreasedManaCostEfficiency@alloy'), one('IncreasedAccuracy', '命中不足時')],
    s: [RES, one('GlobalIncreaseMinionSpellSkillGemLevel', '召喚流必看'), [['CriticalStrikeChance', CRIT], ['CriticalStrikeMultiplier@abyss', CRIT]], CHAOS, DUAL, ...arch, one('SpiritReservationEfficiency@abyss'), RARE, ATTR, BLOODW, RUNEP('berserking')],
  }),
  gloves: ({ def, arch }) => ({
    p: [[['PhysicalDamage', '攻擊流']], [['LightningDamage', '攻擊流'], ['ColdDamage', '攻擊流'], ['FireDamage', '攻擊流']], def, LIFE, RUNEP('marksman'), one('DamagePenetratesElementalResistances@alloy'), RUNEP('decay'), MANA, WARD, one('IncreasedAccuracy', '命中不足時')],
    s: [one('GlobalIncreaseMeleeSkillGemLevel', '近戰流，以 +2 為目標'), [['IncreasedAttackSpeed', '攻擊流'], ['IncreasedCastSpeed@alloy', '法術流']], [['ToLevelOfAllProjectileSkills@marksman', '投射物流，+2'], ['SurpassingChanceToFireAnAdditionalProjectile@marksman']], RES, CHAOS, [['CriticalStrikeChance', CRIT], ['IncreasedCriticalDamageBonus@essence']], DUAL, blood('CriticalStrikesHaveCullingStrike@bloodmark'), ...arch, RARE, [['LifeLeechPermyriad', '攻擊流']], ATTR],
  }),
  boots: ({ def, arch }) => ({
    p: [one('MovementVelocity', '攻略建議至少 30%'), def, LIFE, RUNEP('chronomancy'), MANA, WARD],
    s: [RES, CHAOS, DUAL, blood(['ImmuneToChill@bloodmark'], ['CannotBeFrozen@bloodmark'], 'GrantsSkillDecompose@bloodmark'), ...arch, RARE, RUNEP('chronomancy'), one('SlowPotency@abyss'), ATTR, one('LifeRegeneration'), [['ReducedFreezeDuration', '沒有免疫冰凍時'], ['ReducedChillDuration', '沒有免疫冰緩時']]],
  }),
  shield: ({ def, arch }) => ({
    p: [one('LocalIncreasedBlockPercentage'), def, LIFE, one('ThornsPhysicalDamage', '荊棘流'), WARD],
    s: [[['MaximumElementalResistance'], ['MaximumResistances@abyss'], [/^Maximum(Chaos|Fire|Cold|Lightning)Resist/]], RES, CHAOS, blood('ToMaximumBlockChance@bloodmark', 'HitsAgainstYouHaveReducedCriticalDamageBonus@bloodmark'), one('MaximumBlockChance@abyss'), DUAL, ...arch, one('ReducedPhysicalDamageTaken'), one('ChanceToTakeCriticalStrikeUpdated@abyss'), ATTR, one('StunThreshold')],
  }),
};
const lists = {
  ...Object.fromEntries(['dagger', 'claw', 'one-hand-sword', 'one-hand-axe', 'one-hand-mace', 'flail', 'quarterstaff', 'two-hand-sword', 'two-hand-axe', 'two-hand-mace', 'talisman', 'spear'].map(id => [id, martial])),
  bow: ranged(one('AdditionalArrowChanceCanExceed100%')), crossbow: ranged(one('AdditionalAmmo')), trap,
  wand: spell('Wand'), staff: spell('Staff'),
  sceptre: {
    p: [[['LocalIncreasedSpiritPercent'], ['LocalIncreasedSpiritAndMana']], one('GlobalIncreaseMinionSpellSkillGemLevelWeapon'), one('AlliesInPresenceAllDamage'), [['AlliesInPresenceAddedPhysicalDamage', '攻擊型召喚物'], ['AlliesInPresenceAddedFireDamage', '攻擊型召喚物'], ['AlliesInPresenceAddedColdDamage', '攻擊型召喚物'], ['AlliesInPresenceAddedLightningDamage', '攻擊型召喚物']], MANA, RUNE],
    s: [[['AlliesInPresenceIncreasedAttackSpeed', '攻擊型召喚物'], ['AlliesInPresenceIncreasedCastSpeed', '施法型召喚物']], [['AlliesInPresenceCriticalStrikeChance'], ['AlliesInPresenceCriticalStrikeMultiplier']], one('MinionLife'), one('AuraSkillsHaveIncreasedMagnitudes@essence'), one('AlliesInPresenceAllResistances'), one('PresenceRadius'), BLOODW, one('ManaRegeneration'), ATTR, one('AlliesInPresenceLifeRegeneration')],
  },
  focus: {
    p: [[['GlobalIncreaseSpellSkillGemLevel'], ['GlobalIncreaseMinionSpellSkillGemLevel@abyss', '召喚流']], [['FocusMoreSpellDamage']], defence('int').def, MANA, [[/ToMaximumLife@/]], one('CurseEffectiveness@abyss', '詛咒流'), one('SpellAreaOfEffectPercent@abyss'), one('OfferingEffect@abyss', '奉獻流'), WARD],
    s: [[['IncreasedCastSpeed'], [/ExtraColdDamageIncreased@alloy/]], [['SpellCriticalStrikeChance', CRIT], ['SpellCriticalStrikeMultiplier', CRIT]], RES, one('ManaRegeneration'), one('EnergyShieldRegeneration', '能量護盾流'), CHAOS, DUAL, blood('IncreasedCooldownRecoveryRate@bloodmark'), one('SpellChanceToFireTwoAdditionalProjectiles@abyss', '投射物法術'), ATTR],
  },
  quiver: {
    p: [one('DamageWithBowSkills'), one('PhysicalDamage'), [['LightningDamage', '元素流'], ['ColdDamage', '元素流'], ['FireDamage', '元素流']], one('ProjectileSpeed'), one('IncreasesToProjectileDamageApplyToBowDamage@abyss'), one('IncreasedAccuracy', '命中不足時')],
    s: [one('GlobalIncreaseProjectileSkillGemLevel'), one('IncreasedAttackSpeed'), one('AdditionalArrowChanceCanExceed100%'), [['AttackCriticalStrikeChance', CRIT], ['AttackCriticalStrikeMultiplier', CRIT]], one('ChanceToPierce'), one('ChanceAttackFiresAdditionalProjectilesWhileMoving@abyss'), ATTR, one('LifeGainedFromEnemyDeath')],
  },
  amulet: {
    p: [one('BaseSpirit', '攻略把精魂列為項鍊重點'), [['MaximumLifeIncreasePercent'], ['IncreasedLife']], [['GlobalEnergyShieldPercent', '能量護盾流'], ['EnergyShield', '能量護盾流'], ['AllDefences@abyss'], ['GlobalEvasionRatingPercent', '閃避流'], ['GlobalPhysicalDamageReductionRatingPercent', '護甲流']], one('ToMaximumQuality@essence', '配合催化劑可再加技能等級'), one('SpellDamage', '法術流'), one('ItemFoundRarityIncreasePrefix', '打寶用'), [['IncreasedMana'], ['MaximumManaIncreasePercent']], one('MaximumEnergyShieldFromBodyArmour@abyss', '能量護盾流'), [[/@otherworldly$/]], one('IncreasedAccuracy', '命中不足時')],
    s: [[['GlobalIncreaseSpellSkillGemLevel', '法術流，以 +3 為目標'], ['GlobalIncreaseMeleeSkillGemLevel', '近戰流，以 +3 為目標'], ['GlobalIncreaseProjectileSkillGemLevel', '投射物流'], ['GlobalIncreaseMinionSpellSkillGemLevel', '召喚流'], ['GlobalSkillGemLevel@abyss', '全流派通用']], one('IncreasedCastSpeed', '法術流'), [['CriticalStrikeMultiplier', CRIT], ['CriticalStrikeChance', CRIT]], [['AllResistances'], ...RES], ATTR.map(([i]) => [i]).concat([['AllAttributes']]).reverse(), CHAOS, one('IncreasedSkillSpeed@abyss'), blood('GrantsSkillSigilOfPower@bloodmark', 'GrantsSkillSpellslinger@bloodmark', 'GrantsSkillUnleash@bloodmark'), DUAL, RARE],
  },
  ring: {
    p: [one('PhysicalDamage', '攻擊流；物理流占比最高'), [['LightningDamage', '攻擊流'], ['ColdDamage', '攻擊流'], ['FireDamage', '攻擊流']], LIFE, one('ItemFoundRarityIncreasePrefix', '打寶用'), MANA, one('SpellDamage', '法術流'), [['LightningDamagePercentage'], ['ColdDamagePercentage'], ['FireDamagePercentage'], ['IncreasedChaosDamage']], one('MinionDamage', '召喚流'), [[/ExtraDamage.*@otherworldly|AsExtra.*@otherworldly/, '法術流']], one('IncreasedAccuracy', '命中不足時')],
    s: [[['AllResistances'], ...RES], CHAOS, one('GlobalIncreaseSpellSkillGemLevel', '法術流'), [['IncreasedCastSpeed', '法術流'], ['IncreasedAttackSpeed@alloy', '攻擊流']], [['AllAttributes'], ...ATTR.map(([i]) => [i])], DUAL, blood('IncreasedReservationEfficiencyOfSkills@bloodmark'), RARE, one('IncreasedSkillSpeed@abyss'), [['LifeLeechPermyriad', '攻擊流'], ['ManaLeechPermyriad', '攻擊流']]],
  },
  belt: {
    p: [LIFE, [['PhysicalDamageReductionRating', '護甲流'], ['EnergyShield', '能量護盾流']], [['AllFlaskChargeGeneration'], ['CharmChargeGeneration@abyss']], MANA, [['BeltFlaskLifeRecoveryRate'], ['BeltFlaskManaRecoveryRate']], one('DamageRemovedFromManaBeforeLife', '堆魔力的流派'), one('FlaskChanceToNotConsumeCharges@abyss'), one('SpellCooldownRecovery', '法術流'), one('MinionCommandSkillDamage', '召喚流'), one('BeltIncreasedCharmDuration')],
    s: [RES, CHAOS, ATTR, DUAL, blood('CharmSlots@bloodmark', 'IncreasedBonusesGainedFromLeftEquippedRing@bloodmark', 'IncreasedBonusesGainedFromRightEquippedRing@bloodmark', 'GrantsSkillPurityOfFire@bloodmark', 'GrantsSkillPurityOfIce@bloodmark', 'GrantsSkillPurityOfLightning@bloodmark'), one('GlobalIncreaseMinionSpellSkillGemLevel', '召喚流'), [['BeltIncreasedFlaskChargesGained'], ['BeltReducedFlaskChargesUsed'], ['BeltIncreasedCharmChargesGained'], ['BeltReducedCharmChargesUsed']], one('LifeRegeneration'), [['ManaRegeneration']], one('StunThreshold')],
  },
  buckler: slot.shield(defence('dex')), 'tower-shield': slot.shield(defence('str')), targe: slot.shield(defence('str-dex')), 'crest-shield': slot.shield(defence('str-int')),
};
const SRC = {
  trap: ['https://rankedboost.com/path-of-exile-2/builds/shrapnel-trap-infiltrator/', 'https://overgear.com/guides/poe-2/trap-infiltrator/'],
  wand: [M + 'caster-staff-crafting-guide'], staff: [M + 'caster-staff-crafting-guide'], dagger: [M + 'mid-tier-dagger-crafting-guide'], amulet: [M + '4-spells-spirit-amulet-crafting-guide'],
  gloves: [M + '2-projectile-gloves-crafting-guide-spark-ice-shot-and-lightning-arrow'], 'body-armour': [M + 'cold-spellcaster-es-body-armour-heart-of-ice-crafting-guide'],
};
const BASIS = '排序依 1.0 攻略對各部位的建議，再用 poe.ninja 的公開總表（流派、武器、主要傷害類型的占比）調整先後。poe.ninja 沒有公開詞綴使用率，所以名次是判斷，不是統計。';

const FILL = '補滿十大項用，屬推測';
const JUNK = /AttributeRequirements|LightRadius|EssenceAbyss|MarkOfTheAbyssalLord|GoldDropped|StunThreshold$/;
const srcOrder = m => (!m.src ? 0 : m.src === 'desecrated' ? 1 : m.src === 'genesis' ? 2 : 3) + (JUNK.test(m.id) ? 10 : 0);
/** 不足十大項的一側，用剩下的大項補滿；補到沒有為止 */
function fillUp(pool, mods) {
  for (const t of ['p', 's']) {
    const all = groups(pool, t);
    const used = new Set(mods.map(m => m.id));
    const has = g => g.mods.some(m => used.has(m.id) && mods.find(x => x.id === m.id).priority !== 'avoid');
    const rest = all.filter(g => !g.mods.some(m => used.has(m.id))).sort((a, b) => Math.min(...a.mods.map(srcOrder)) - Math.min(...b.mods.map(srcOrder)));
    const at = mods.findIndex(m => m.priority === 'avoid');
    const add = rest.slice(0, Math.max(0, TOP - all.filter(has).length)).map(g => ({ id: [...g.mods].sort((a, b) => srcOrder(a) - srcOrder(b))[0].id, priority: 'ok', note: FILL }));
    mods.splice(at < 0 ? mods.length : at, 0, ...add);
  }
  return mods;
}

// 內建的停手目標：[短名, 要幾條, 詞綴 id 的 regex]。人工預設，使用者可以在主視窗改。
const G_LIFE = ['生命', 1, /^IncreasedLife$|^MaximumLifeIncreasePercent$|^IncreasedMaximumLife@/];
const G_RES = n => ['抗性', n, /^(Fire|Cold|Lightning|All)Resistances?$|^ChaosResistance$|AndChaosDamageResistance@/];
const G_HIT = ['傷害', 2, /^LocalPhysicalDamage(Percent)?$|^LocalIncreasedPhysicalDamagePercentAndAccuracyRating$|^Local(Fire|Cold|Lightning)Damage$|^GainOfDamageAsExtra\w+@essence$/];
const G_SPEED = ['攻速', 1, /^(Local)?IncreasedAttackSpeed$/], G_CAST = ['施法速度', 1, /^IncreasedCastSpeed$/];
const G_LEVEL = ['技能等級', 1, /^GlobalIncrease\w*SkillGemLevel(Weapon)?$|^GlobalSkillGemLevel@/];
const G_DEF = ['防禦', 1, /^Local(PhysicalDamageReductionRating|EvasionRatingIncrease|EnergyShield)Percent$|^LocalArmourAnd(Evasion|EnergyShield)$|^LocalEvasionAndEnergyShield$|^LocalArmourAndEvasionAndEnergyShield$|^LocalIncreased\w+And(Life|Base)$/];
const G_SPELL = [['法術傷害', 1, /^(Wand|Staff|Focus)MoreSpellDamage/], G_LEVEL, G_CAST];
const GOALS = {
  boots: [['跑速 30%', 1, /^MovementVelocity$/], G_LIFE, G_RES(2)], 'body-armour': [G_DEF, G_LIFE, G_RES(2)], helmet: [G_DEF, G_LIFE, G_RES(2)], gloves: [G_LIFE, G_RES(2)],
  buckler: [G_DEF, G_LIFE, G_RES(2)], 'tower-shield': [G_DEF, G_LIFE, G_RES(2)], targe: [G_DEF, G_LIFE, G_RES(2)], 'crest-shield': [G_DEF, G_LIFE, G_RES(2)],
  ring: [G_LIFE, G_RES(2)], belt: [G_LIFE, G_RES(2)], amulet: [G_LEVEL, G_LIFE, G_RES(1)],
  wand: G_SPELL, staff: G_SPELL, focus: G_SPELL, sceptre: [['精魂', 1, /^LocalIncreasedSpirit/], ['召喚物等級', 1, /^GlobalIncreaseMinion\w*SkillGemLevel/]],
  quiver: [['傷害', 1, /^(DamageWithBowSkills|(Physical|Fire|Cold|Lightning)Damage)$/], ['投射物等級', 1, /^GlobalIncreaseProjectileSkillGemLevel$/], G_SPEED],
  trap: [G_HIT, ['陷阱等級', 1, /^GlobalIncreaseTrapSkillGemLevelWeapon$/]],
};
const goalsOf = (pool, slotId) => (GOALS[slotId] ?? [G_HIT, G_SPEED]).map(([name, n, re]) => {
  const mods = pool.mods.filter(m => m.t !== 'x' && re.test(m.id)).map(m => m.id);
  if (mods.length < n) throw new Error(`${pool.id} 的目標「${name}」只對到 ${mods.length} 條`);
  return { name, n, mods };
});
// 指定流派的配方：每條「必要」都是一個目標
const NAMES = { WandMoreSpellDamage: '更多法術傷害', StaffMoreSpellDamage: '更多法術傷害', GlobalIncreaseSpellSkillGemLevelWeapon: '法術等級', IncreasedCastSpeed: '施法速度', SpellCriticalStrikeChance: '法術暴擊率', DamageGainedAsFire: '額外火焰傷害', GlobalIncreaseColdSpellSkillGemLevelWeapon: '冰冷法術等級', ElementalExposureEffect: '曝曬效果' };
const mustGoals = r => r.mods.filter(m => m.priority === 'must').map(m => { if (!NAMES[m.id]) throw new Error(`${r.id}：${m.id} 沒有短名`); return { name: NAMES[m.id], n: 1, mods: [m.id] }; });

const unknown = new Set();
function generic(pool) {
  const m = pool.id.match(/^(body-armour|helmet|gloves|boots)-(.+)$/);
  const list = m ? slot[m[1]](defence(m[2])) : lists[pool.id];
  const mods = [];
  for (const t of ['p', 's']) {
    const used = new Set(mods.map(x => x.id));
    const all = groups(pool, t), picked = new Map();
    list[t].forEach((item, i) => {
      const found = item.flatMap(([want, note]) => pool.mods.filter(d => d.t === t && !used.has(d.id) && (want instanceof RegExp ? want.test(d.id) : want === d.id)).map(d => { used.add(d.id); return { d, note }; }));
      if (!found.length) { unknown.add(`${pool.id} ${t} ${item[0][0]}`); return; }
      const first = all.find(g => g.mods.includes(found[0].d));
      for (const { d, note } of found) {
        const g = all.find(x => x.mods.includes(d));
        // 同一格裡取得方式不同的會拆成另一大項，往後放兩名，不搶在下一個首選前面
        if (!picked.has(g)) picked.set(g, { at: g === first ? i : i + 2.5, mods: [] });
        picked.get(g).mods.push({ d, note });
      }
    });
    [...picked.values()].sort((a, b) => a.at - b.at).slice(0, TOP).forEach(({ mods: group }, i) => {
      for (const { d, note } of group) mods.push({ id: d.id, priority: d.id === 'MovementVelocity' ? 'must' : i < 3 ? 'good' : 'ok', ...(d.id === 'MovementVelocity' ? { minTier: 2 } : {}), // T2 就是 30%
        ...(note ? { note } : {}) });
    });
  }
  return {
    id: 'top-' + pool.id, name: '通用優先：' + pool.zh, pool: pool.id, bases: [], target: '還沒決定流派時的參考', minIlvl: 1, updated: '2026-12-26',
    mods: fillUp(pool, mods), goals: goalsOf(pool, m?.[1] ?? pool.id), stop: [], notes: BASIS, sources: [...GEAR, ...(SRC[m?.[1] ?? pool.id] ?? []), NINJA],
  };
}

const specific = old.filter(r => !r.id.startsWith('top-')).map(r => ({ ...r, mods: fillUp(pools.find(p => p.id === r.pool), r.mods.filter(m => m.note !== FILL)), goals: mustGoals(r) }));
const recipes = [...specific, ...pools.map(generic)];
writeFileSync(new URL('data/recipes.json', root), JSON.stringify({ format: 'kaji-recipe', version: 1, recipes }));
console.log(`${recipes.length} 份配方`);
if (process.argv.includes('--verbose')) console.log('該類別沒有的詞綴：\n' + [...unknown].join('\n'));
