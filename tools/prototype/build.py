import json,os,collections,re
W=os.path.expanduser('~/work/')
pools=json.load(open(W+'skill/kaji-recipe/references/mods.json'))
htc=json.load(open('/home/user/dboire9/poe2_htc/data/patches/1.0.0/mods.json'))['mods']
lz=json.load(open('/home/user/andyanthoine/lazypoe2/src/data/mod-data.json'))
H={m['id']:m for m in htc if m.get('source')=='normal'}
cats={k.split('/')[0] for k in H}
MAP={'wand':'Wands','sceptre':'Sceptres','dagger':'Daggers','one-hand-sword':'OneHand_Swords','one-hand-mace':'OneHand_Maces','spear':'Spears','staff':'Staves','quarterstaff':'Quarterstaves','bow':'Bows','crossbow':'Crossbows','two-hand-sword':'TwoHand_Swords','two-hand-mace':'TwoHand_Maces','focus':'Foci','quiver':'Quivers','buckler':'Bucklers','tower-shield':'Tower_Shields','targe':'Targes','crest-shield':'Crest_Shields','amulet':'Amulets','ring':'Rings','belt':'Belts'}
for a,b in (('body-armour','Body_Armours'),('helmet','Helmets'),('gloves','Gloves'),('boots','Boots')):
  for s in('str','dex','int','str-dex','str-int','dex-int'): MAP[a+'-'+s]=b+'_'+s.replace('-','_')
P={p['id']:p for p in pools}
# --- 修正塔盾：原本把沒有屬性標籤的 Golden Shield 當成整類
def tmpl(i,pref):
  for q in pref+list(P):
    for m in P[q]['mods']:
      if m['id']==i: return m
RNG=lambda r:'–'.join(dict.fromkeys(str(abs(x)) for x in r))
ts=P['tower-shield']; old={m['id']:m for m in ts['mods']}; new=[]
for k,h in H.items():
  c,i=k.split('/')
  if c!='Tower_Shields' or i.startswith('Rune_'): continue
  t=tmpl(i,['boots-str','body-armour-str']) or {'zh':'#%額外物理傷害減免','en':'#% additional Physical Damage Reduction'}
  if i in old and [z['l'] for z in old[i]['tiers']]==[z['ilvl'] for z in h['tiers']][::-1]: m=dict(old[i])
  else:
    m={'id':i,'t':h['type'][0],'zh':t['zh'],'en':t['en'],'tiers':[{'l':z['ilvl'],'v':[RNG(r) for r in z['ranges']]} for z in h['tiers']][::-1]}
    print('塔盾新增',i,m['zh'],m['tiers'][0])
  new.append(m)
drop=[i for i in old if '@' not in i and i not in{m['id'] for m in new}]; print('塔盾移除',drop)
ts['mods']=new+[m for m in ts['mods'] if '@' in m['id']]
ts['bases']=[{k:v for k,v in b.items() if k!='no'} for b in ts['bases'] if b['en']!='Golden Shield']
# --- 戒指／腰帶：只有創世樹能產生的詞綴
for pid in('ring','belt'):
  for m in P[pid]['mods']:
    if not m.get('src') and f"{MAP[pid]}/{m['id']}" not in H: m['src']='genesis'
# --- 權重
LB={'claw':'Claw','one-hand-axe':'One Hand Axe','two-hand-axe':'Two Hand Axe','flail':'Flail','talisman':'Talisman'}
lw=lz['weights']; est=set(lw['estimated'])
def spawns(m,tags):
  for t,v in m['spawn']:
    if t in tags: return v>0
stat=collections.Counter(); unk=[]
for p in pools:
  c=MAP.get(p['id'])
  tags=page=None
  if c is None:
    if p['id'] in LB: b=[(n,x) for n,x in lz['bases'].items() if x['itemClass']==LB[p['id']]]
    else:
      cls={'body-armour':'Body Armour','helmet':'Helmet','gloves':'Gloves','boots':'Boots'}[p['id'][:-len('-str-dex-int')]]
      b=[(n,x) for n,x in lz['bases'].items() if x['itemClass']==cls and 'str_dex_int_armour' in x['tags']]
    page=collections.Counter(lw['bases'].get(n) for n,_ in b).most_common(1)[0][0]
    tags=[x['tags'] for _,x in b if 'runeforged' not in x['tags']][0]; print(p['id'],'→',page,'估計' if page in est or not page else '')
  for m in p['mods']:
    if m.get('src'): continue
    if c:
      h=H[f"{c}/{m['id']}"]; by={t['ilvl']:t for t in h['tiers']}
      ts_=[by[t['l']] for t in m['tiers']]; w=[t['weight'] for t in ts_]; src={t.get('weightSource') for t in ts_}
      if any(s and s.startswith('placeholder') for s in src): w=None
      e=any(s and s.startswith('inferred') for s in src)
    else:
      cand=[x for x in lz['mods'] if x['type']==m['id'] and spawns(x,tags)]; by={x['level']:x for x in cand}
      w=[]
      for t in m['tiers']:
        x=by.get(t['l']); pg=lw['pages'].get(page,{}) if page else {}
        w.append(None if not x else pg[x['id']] if x['id'] in pg else lw['mods'].get(x['id']))
      if any(v is None for v in w):
        # 退回同類武器／防具的相同詞綴
        for q in (['TwoHand_Maces','TwoHand_Swords','Quarterstaves'] if p['id'] in('two-hand-axe','talisman') else ['OneHand_Maces','OneHand_Swords','Daggers','Spears'])+[x for x in cats if x.startswith({'body':'Body','helm':'Helm','glov':'Glov','boot':'Boot'}.get(p['id'][:4],'~'))]:
          h=H.get(f"{q}/{m['id']}")
          if h and {t['ilvl'] for t in h['tiers']}>={t['l'] for t in m['tiers']}:
            by2={t['ilvl']:t['weight'] for t in h['tiers']}; w=[by2[t['l']] for t in m['tiers']]; e2=True; break
        else: w=None
      e=page in est or page is None or 'e2' in dir() and e2; e2=False
    if w is None or max(w)<=1: unk.append((p['id'],m['id'],w)); stat['unk']+=1; continue
    m['w']=w[0] if len(set(w))==1 else w
    if e: m['we']=1
    stat['est' if e else 'ok']+=1
print(stat,unk)
json.dump(pools,open(W+'out/mods.json','w'),ensure_ascii=False,separators=(',',':'))
for i in('claw','talisman','tower-shield','body-armour-str-dex-int','boots-dex','buckler','belt','ring','amulet'):
  for t in'ps': print(i,t,[(m['id'],m.get('w') if not isinstance(m.get('w'),list) else m['w'][0],m.get('we',0)) for m in P[i]['mods'] if m['t']==t and not m.get('src')])
# 與 LazyPoe2 的權重交叉比對
PG={'Wands':'Wands','Bows':'Bows','Rings':'Rings','Belts':'Belts','Amulets':'Amulets','Boots_dex':'Boots_dex','Body_Armours_int':'Body_Armours_int','OneHand_Maces':'One_Hand_Maces','Quarterstaves':'Quarterstaves'}
LV=collections.defaultdict(dict)
for x in lz['mods']: LV[(x['type'],x['level'])][x['id']]=x
same=diff=0;D=[]
for pid,c in MAP.items():
  if c not in PG: continue
  for m in P[pid]['mods']:
    if 'w' not in m or m.get('we'): continue
    ws=m['w'] if isinstance(m['w'],list) else [m['w']]*len(m['tiers'])
    for t,a in zip(m['tiers'],ws):
      vs={(lw['pages'].get(PG[c],{}).get(i,lw['mods'].get(i))) for i in LV[(m['id'],t['l'])]}-{None}
      if not vs: continue
      if a in vs: same+=1
      else: diff+=1; D.append((pid,m['id'],t['l'],a,vs))
print('交叉比對 相同',same,'不同',diff,D[:25])
