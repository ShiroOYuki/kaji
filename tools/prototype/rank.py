import json,os
W=os.path.expanduser('~/work/')
P={p['id']:p for p in json.load(open(W+'out/mods.json'))}
SRC=['https://conquestcapped.com/guides/path-of-exile-2/weapon-crafting/']
GSRC=['https://www.iggm.com/news/poe-2-patch-0-5-0-best-gear-affixes-guide-top-mods-for-every-equipment-slot']
N={}
def n(i,t): return (i,t)
RES=['FireResistance','ColdResistance','LightningResistance','ChaosResistance']
ELE=[n('LocalLightningDamage','元素流優先'),n('LocalColdDamage','元素流'),n('LocalFireDamage','元素流')]
PHYS=['LocalPhysicalDamagePercent','LocalPhysicalDamage','LocalIncreasedPhysicalDamagePercentAndAccuracyRating']+ELE
def melee(p):
  ids={m['id'] for m in P[p]['mods']}
  lv='GlobalIncreaseMeleeSkillGemLevelWeapon' if 'GlobalIncreaseMeleeSkillGemLevelWeapon' in ids else 'GlobalIncreaseMeleeSkillGemLevel'
  return PHYS,['LocalIncreasedAttackSpeed',lv,n('LocalCriticalStrikeChance','暴擊流'),n('LocalCriticalStrikeMultiplier','暴擊流'),'LifeLeechLocalPermyriad']
def ranged(extra):
  return PHYS,['GlobalIncreaseProjectileSkillGemLevelWeapon','LocalIncreasedAttackSpeed',n('LocalCriticalStrikeChance','暴擊流'),n('LocalCriticalStrikeMultiplier','暴擊流'),extra]
L={}
for p in('dagger','claw','one-hand-sword','one-hand-axe','one-hand-mace','flail','quarterstaff','two-hand-sword','two-hand-axe','two-hand-mace','talisman'): L[p]=melee(p)
L['spear']=(PHYS,['LocalIncreasedAttackSpeed',n('GlobalIncreaseMeleeSkillGemLevel','近戰流'),n('GlobalIncreaseProjectileSkillGemLevelWeapon','投射流可替代近戰等級'),n('LocalCriticalStrikeChance','暴擊流'),n('LocalCriticalStrikeMultiplier','暴擊流')])
L['bow']=ranged('AdditionalArrowChanceCanExceed100%'); L['crossbow']=ranged('AdditionalAmmo')
for p,m,h in(('wand','WandMoreSpellDamage','WandMoreSpellDamageManaHybrid'),('staff','StaffMoreSpellDamage','StaffMoreSpellDamageManaHybrid')):
  L[p]=([m,n('GlobalIncreaseSpellSkillGemLevelWeapon','單一屬性流派可換成該屬性的技能等級'),n('DamageGainedAsLightning','三種額外元素傷害價值相近'),'DamageGainedAsCold','DamageGainedAsFire',h,'IncreasedMana'],
        ['IncreasedCastSpeed',n('SpellCriticalStrikeChance','暴擊流'),n('SpellCriticalStrikeMultiplier','暴擊流'),n('SpellChanceToFireTwoAdditionalProjectiles','投射物法術'),'ManaRegeneration'])
L['sceptre']=(['LocalIncreasedSpiritPercent','GlobalIncreaseMinionSpellSkillGemLevelWeapon','AlliesInPresenceAllDamage','LocalIncreasedSpiritAndMana',n('AlliesInPresenceAddedPhysicalDamage','攻擊型召喚物')],
  [n('AlliesInPresenceIncreasedAttackSpeed','攻擊型召喚物'),n('AlliesInPresenceIncreasedCastSpeed','施法型召喚物'),'AlliesInPresenceCriticalStrikeMultiplier','AlliesInPresenceCriticalStrikeChance','MinionLife'])
L['focus']=(['FocusMoreSpellDamage','GlobalIncreaseSpellSkillGemLevel','LocalEnergyShieldPercent','LocalEnergyShield','LocalIncreasedEnergyShieldAndMana','IncreasedMana'],
  ['IncreasedCastSpeed',n('SpellCriticalStrikeChance','暴擊流'),n('SpellCriticalStrikeMultiplier','暴擊流'),'ManaRegeneration','EnergyShieldRegeneration'])
L['quiver']=(['DamageWithBowSkills','PhysicalDamage','LightningDamage','ColdDamage','FireDamage'],
  ['GlobalIncreaseProjectileSkillGemLevel','IncreasedAttackSpeed',n('AttackCriticalStrikeMultiplier','暴擊流'),n('AttackCriticalStrikeChance','暴擊流'),'AdditionalArrowChanceCanExceed100%'])
L['amulet']=([n('BaseSpirit','需要精魂的流派最重要'),'MaximumLifeIncreasePercent',n('GlobalEnergyShieldPercent','能量護盾流'),'IncreasedLife',n('EnergyShield','能量護盾流'),n('SpellDamage','法術流')],
  [n('GlobalIncreaseSpellSkillGemLevel','法術流'),n('GlobalIncreaseMeleeSkillGemLevel','近戰流'),n('GlobalIncreaseProjectileSkillGemLevel','投射物流'),n('GlobalIncreaseMinionSpellSkillGemLevel','召喚流'),n('CriticalStrikeMultiplier','暴擊流'),n('IncreasedCastSpeed','法術流')])
L['ring']=([n('PhysicalDamage','攻擊流'),n('LightningDamage','攻擊流'),'IncreasedLife','ItemFoundRarityIncreasePrefix',n('IncreasedMana','法術流'),n('ColdDamage','攻擊流'),n('FireDamage','攻擊流')],
  ['AllResistances','ChaosResistance',n('IncreasedCastSpeed','法術流可排第一'),'FireResistance','ColdResistance','LightningResistance','ItemFoundRarityIncrease'])
L['belt']=(['IncreasedLife','AllFlaskChargeGeneration','BeltFlaskLifeRecoveryRate','IncreasedMana','BeltFlaskManaRecoveryRate'],RES+[n('Strength','補需求或力量流')])
# 防具：依屬性組合挑對應的防禦詞
D={'str':('LocalPhysicalDamageReductionRatingPercent','LocalPhysicalDamageReductionRating','Armour'),
 'dex':('LocalEvasionRatingIncreasePercent','LocalEvasionRating','Evasion'),
 'int':('LocalEnergyShieldPercent','LocalEnergyShield','EnergyShield'),
 'str-dex':('LocalArmourAndEvasion','LocalBaseArmourAndEvasionRating','ArmourAndEvasion'),
 'str-int':('LocalArmourAndEnergyShield','LocalBaseArmourAndEnergyShield','ArmourAndEnergyShield'),
 'dex-int':('LocalEvasionAndEnergyShield','LocalBaseEvasionRatingAndEnergyShield','EvasionAndEnergyShield'),
 'str-dex-int':('LocalArmourAndEvasionAndEnergyShield','LocalBaseArmourAndEvasionRating','')}
ARCH={'str':n('ArmourAppliesToElementalDamage','護甲流'),'dex':n('EvasionAppliesToDeflection','閃避流'),'int':n('EnergyShieldRegeneration','能量護盾流')}
for a,(pc,fl,h) in D.items():
  arch=[ARCH[x] for x in a.split('-')]
  tri=a=='str-dex-int'; es='int' in a
  extra=['LocalBaseArmourAndEnergyShield','LocalBaseEvasionRatingAndEnergyShield'] if tri else []
  # 含能量護盾的底先看護盾，純護甲／閃避先看生命
  head=[pc,'IncreasedLife'] if es else ['IncreasedLife',pc]
  life=[] if tri else [f'LocalIncreased{h}AndLife']; mana=[] if tri else [f'LocalIncreased{h}AndMana']
  base=[] if tri else [f'LocalIncreased{h}AndBase']; stun=[] if tri else [f'Local{h}AndStunThreshold']
  L['body-armour-'+a]=([*head,*base,fl,*extra,*life,n('BaseSpirit','召喚或需要精魂的流派可排第一')],[*arch,*RES])
  L['helmet-'+a]=([*head,fl,*extra,*life,*mana,'ItemFoundRarityIncreasePrefix'],[*RES,n('CriticalStrikeChance','暴擊流'),n('GlobalIncreaseMinionSpellSkillGemLevel','召喚流可排第一'),*arch])
  atk=[n('PhysicalDamage','攻擊流可排第一'),n('LightningDamage','攻擊流')]
  L['gloves-'+a]=([*head,*atk,*life,fl,*extra],[n('IncreasedAttackSpeed','攻擊流'),n('GlobalIncreaseMeleeSkillGemLevel','近戰流'),n('CriticalStrikeChance','暴擊流'),*RES])
  L['boots-'+a]=(['MovementVelocity',*head,fl,*extra,*stun,'IncreasedMana'],[*RES,*arch])
def shield(pc,fl,st,arch): return ([ 'LocalIncreasedBlockPercentage',pc,'IncreasedLife',st,*fl,'ThornsPhysicalDamage'],['MaximumElementalResistance',*RES,*arch])
L['tower-shield']=shield(D['str'][0],[D['str'][1]],'LocalArmourAndStunThreshold',[ARCH['str'],'ReducedPhysicalDamageTaken'])
L['buckler']=shield(D['dex'][0],[D['dex'][1]],'LocalEvasionAndStunThreshold',[ARCH['dex']])
L['targe']=shield(D['str-dex'][0],[D['str-dex'][1]],'LocalArmourAndEvasionAndStunThreshold',[ARCH['str'],ARCH['dex']])
L['crest-shield']=shield(D['str-int'][0],[D['str-int'][1]],'LocalArmourAndEnergyShieldAndStunThreshold',[ARCH['str'],ARCH['int']])
out=[]
for pid,p in P.items():
  ids={m['id']:m for m in p['mods']}; mods=[]
  for t,l in zip('ps',L[pid]):
    k=0
    for x in l:
      i,note=x if isinstance(x,tuple) else (x,None)
      m=ids.get(i)
      if not m or m['t']!=t:
        print('略過',pid,t,i); continue
      k+=1; o={'id':i,'priority':'must' if i=='MovementVelocity' else 'good' if k<=3 else 'ok'}
      if note:o['note']=note
      mods.append(o)
    if k<5: print('不足五條',pid,t,k)
  g=p['cat']; wp='武器' in g
  out.append({'id':'top-'+pid,'name':'通用優先：'+p['zh'],'pool':pid,'bases':[],'target':'還沒決定流派時的參考','minIlvl':1,'updated':'2026-12-26','mods':mods,'stop':[],
   'notes':'通用排序，屬推測：參考攻略對各部位的建議再排出名次，不是市價統計。每條註明的流派不同時，請自行調整順序。','sources':SRC if wp else GSRC})
sp=json.load(open(W+'skill/kaji-recipe/references/example.json'))['recipes']
def ins(r,l,after=None):
  have={m['id'] for m in r['mods']}
  k=next((i for i,m in enumerate(r['mods']) if m['priority']=='avoid'),len(r['mods']))
  r['mods'][k:k]=[{'id':i,'priority':'ok',**({'note':t} if t else {})} for i,t in l if i not in have]
G='屬推測'
ins(sp[0],[('DamageGainedAsLightning','配合自己的傷害屬性，也可選冰冷或火焰，'+G),('ManaRegeneration',G),('SpellChanceToFireTwoAdditionalProjectiles','投射物法術才需要，'+G)])
ins(sp[1],[('DamageGainedAsCold','可與額外火焰傷害並存，'+G),('StaffMoreSpellDamageManaHybrid',G),('FreezeDamageIncrease','靠冰凍控場時，'+G)])
ins(sp[2],[('GlobalIncreaseSpellSkillGemLevelWeapon','副手不靠傷害，前綴有就好，'+G),('GlobalIncreaseColdSpellSkillGemLevelWeapon','冰霜炸彈流，'+G),('IncreasedMana',G),('StaffMoreSpellDamage','拿來當主手時才重要，'+G),('StaffMoreSpellDamageManaHybrid',G),('MaximumElementalInfusion',G),('ManaRegeneration',G)])
rec={'format':'kaji-recipe','version':1,'recipes':sp+out}
for r in rec['recipes']:
  ids={m['id']:m for m in P[r['pool']]['mods']}
  assert len({m['id'] for m in r['mods']})==len(r['mods'])
  for t in'ps': assert sum(ids[m['id']]['t']==t and m['priority']!='avoid' for m in r['mods'])>=5,(r['id'],t)
  for t in'ps': assert sum(ids[m['id']]['t']==t and m['priority']=='must' for m in r['mods'])<=3,(r['id'],t)
json.dump(rec,open(W+'out/recipes.json','w'),ensure_ascii=False,separators=(',',':'))
json.dump({**rec,'recipes':sp+[x for x in out if x['id'] in('top-ring','top-boots-dex')]},open(W+'out/example.json','w'),ensure_ascii=False,indent=1)
print(len(rec['recipes']),'份，全部前後綴各至少五條')
for r in out:
  if r['pool'] in('body-armour-str-dex-int','boots-int','ring','buckler','talisman'):
    ids={m['id']:m for m in P[r['pool']]['mods']}; print(r['name'],[ids[m['id']]['zh'] for m in r['mods']])
