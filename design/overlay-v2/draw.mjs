import {readFileSync,writeFileSync} from 'node:fs';import {createRequire} from 'node:module';
const R='D:/CODE/Project/PoE2_Kaji/',S=process.argv[2];
const c=await import('file:///'+R+'tools/.cache/core.mjs');const {_electron}=createRequire(R+'package.json')('playwright-core');
const J=p=>JSON.parse(readFileSync(R+'data/'+p)),P=J('mods.json'),RC=J('recipes.json').recipes;
const pool=P.find(p=>p.id==='boots-str-int'),rec=RC.find(r=>r.id==='top-boots-str-int');
const head='物品種類: 鞋子\n稀有度: 稀有\n魔暴 步伐\n術士護腿\n--------\n護甲: 60\n能量護盾: 20\n--------\n物品等級: 82\n--------\n';
const T=(side,name,text)=>`{ ${side}綴 "${name}" }\n${text}\n`;
const speed=T('前','a','增加30%移動速度'),fire=T('後','b','+38%火焰抗性'),life=T('前','c','+128最大生命'),cold=T('後','d','+41%冰冷抗性'),chaos=T('後','e','+25%混沌抗性'),mana=T('前','f','+95最大魔力');
const read=t=>{const i=c.parseItem(head+t,P);for(const m of i.mods)if(!m.id)throw Error('對不到 '+m.text);return i};
const ic={close:'m3.5 3.5 9 9m0-9-9 9',chevron:'m6 3.5 4.5 4.5L6 12.5',pin:'M5.5 2.5h5M6.5 2.5v4L4.5 9h7l-2-2.5v-4M8 9v4.5'};
const icon=n=>`<svg class="icon ${n}" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ic[n]}"/></svg>`;
// 每種取得方式一個固定顏色；一定帶文字，不只靠顏色分辨
// [深色, 淺色]；依遊戲圖示主色與 poe2db 仿遊戲的詞綴字色調亮或調暗
const PAIR={desecrated:['#9dcf5c','#3d731b'],bloodmark:['#ff5c88','#b80f4c'],rune:['#b9a0ff','#6a3fc4'],essence:['#5fd0e6','#0b6c82'],alloy:['#74a5ff','#1f55b8'],otherworldly:['#cbacc4','#76566e'],genesis:['#ff92cb','#ad2577'],corrupted:['#f2524d','#960a0a'],sacrifice:['#d4b26a','#7d5a10']};
const COLOR=Object.fromEntries(Object.entries(PAIR).map(([k,v])=>[k,v[0]]));
const SRC={desecrated:[['#90a131','#5ca468'],'遠古顎骨的發光處；深淵地圖圖示'],bloodmark:[['#85161a','#771712'],'鮮血標記的血瓶圖示'],rune:[['#713d90','#b4b4ff'],'烏特雷的星空圖示；符文詞綴字色（poe2db）'],essence:[['#2076a3','#43aec3'],'精髓地圖圖示；精髓本身依種類有紅、紫、綠等色'],alloy:[['#2e58a3','#4199d3'],'五種合金圖示的發光處'],otherworldly:[['#613c47','#a3849a'],'畸變的鎖骨圖示；裂痕物品字色（poe2db）'],genesis:[['#853a54','#75385b'],'創生之樹地圖圖示'],corrupted:[['#d20000','#b03c2e'],'汙染字色（poe2db）；瓦爾寶珠圖示'],sacrifice:[['#705d3e','#842821'],'三種奉獻寶珠圖示的金屬外框；紅色內芯留給汙染']};
const NAME={...c.SOURCE,bloodmark:'鮮血',rune:'符文'};
const srcTag=k=>`<i class="src" style="--c:${COLOR[k]}">${NAME[k]}</i>`;
const pct=v=>v==null?'':c.percent(v);
// 示意的目標：跑速、生命、兩條抗性
const GOAL={p:['移動速度','生命'],s:['元素抗性','混沌抗性']};
function overlay({item,verdict,tone='going',pinned,openGroup,plain,footer,noGoal}){
 const col=t=>{
  const have=item.mods.filter(m=>m.side===t),gs=c.grouped(pool,t,c.rows(pool,t,rec,{ilvl:82,base:item.base,present:item.mods}));
  const slots=[...have.map(m=>`<li class="slot got"><b>${m.text}</b><span>T${m.tier}</span></li>`),...Array.from({length:plain?0:3-have.length},()=>`<li class="slot"><span>空位</span></li>`)];
  const full=have.length>=3;
  const list=gs.filter(g=>g.rank&&g.rank<=10&&!g.rows.every(r=>r.present||r.conflict)).map(g=>{
   const name=g.group.zh.replace(/^最大(?=生命|魔力)/,'').replace(/^符文：/,''),has=g.rows.some(r=>r.present),special=g.group.special??(g.rows.every(r=>r.mod.src)?g.rows[0].mod.src:undefined),goal=!noGoal&&!full&&tone!=='done'&&GOAL[t].some(x=>name===x),multi=g.group.mods.length>1,open=openGroup===name;
   const tag=[g.group.kind==='exclusive'&&multi?'<small class="one">擇一</small>':''].join('');
   const kids=open?g.rows.filter(r=>!r.present).map(r=>{const w=c.weight(r.mod,82,1),all=c.weight(r.mod,82);return `<li class="line kid"><span></span><div><b>${c.fill(r.mod.zh,r.mod.tiers[r.best].v)}</b><small>其中 T1 ${pct(r.chance*w/all)}</small></div><em>${pct(r.chance)}</em></li>`}).join(''):'';
   return `<li class="line${goal?' goal':''}"><span class="n">${g.rank}</span><div><b>${name}</b>${multi?icon('chevron').replace('chevron"',`chevron${open?' down':''}"`):''}${tag}${goal?'<i class="need">推薦</i>':''}</div><em>${special?srcTag(special):full?'':pct(g.chance)}</em></li>${kids}`}).join('');
  return `<section><h2>${t==='p'?'前綴':'後綴'}<small>${plain?`讀到 ${have.length} 條`:full?'已滿':`剩 ${3-have.length} 格`}</small></h2><ol class="slots">${slots.join('')}</ol><h3><span>${full?'已滿，要先移除一條':'接下來找'}</span>${full?'':`<small>下一條${t==='p'?'前綴':'後綴'}是它的機率，或取得方式</small>`}</h3><ol class="list">${list}</ol></section>`};
 return `<div class="overlay ${tone}"><header><div class="what"><h1>術士護腿</h1><p>鞋子（護甲／能盾）・物等 82</p></div><select><option>通用優先：鞋子（護甲／能盾）</option></select><div class="acts"><button class="pin${pinned?' on':''}">${icon('pin')}${pinned?'已釘選':'釘選'}</button><button>主視窗</button><button>${icon('close')}</button></div></header><p class="verdict">${verdict}</p><div class="cols">${col('p')}${col('s')}</div><footer><p>${footer??'點浮窗以外的地方會關閉'}</p><button>看全部詞綴</button></footer></div>`}
const css=readFileSync(R+'src/renderer/src/style.css','utf8')+`
.overlay{width:860px;height:600px;background:var(--bg)}body{background:#0b0607}
.verdict{padding:8px 14px 9px;font-size:18px;font-weight:700;line-height:1.35;border-bottom:1px solid var(--line);background:var(--soft)}.verdict span{font-weight:500;color:var(--mute);font-size:var(--sub);margin-left:12px}
.going .verdict b{color:var(--hot);font-weight:900}.done .verdict b{color:var(--got);font-weight:900}
.overlay .cols{gap:22px;padding:0 14px;overflow:auto}
.overlay .cols h2{border:0;padding:7px 0 3px;font-size:16px}
.slots{display:grid;gap:3px}.slot{display:flex;justify-content:space-between;align-items:center;height:26px;padding:0 9px;border-radius:4px;font-size:15px;border:1px dashed #5c3d3f;color:var(--mute)}.slot span{font-size:var(--fine)}
.slot.got{border:1px solid transparent;background:color-mix(in srgb,var(--got) 14%,var(--bg));color:var(--ink)}.slot.got b{font-weight:500}.slot.got span{color:var(--got);font-weight:700;font-size:var(--sub)}
h3{margin:9px 0 2px;font-size:var(--sub);font-weight:700;display:flex;justify-content:space-between;align-items:baseline;padding-bottom:3px;border-bottom:1px solid #5c3d3f}h3 small{font-size:var(--fine)}
.line{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:8px;align-items:center;min-height:29px;padding:0 6px 0 2px;font-size:15px;border-bottom:1px solid var(--line)}.line:last-child{border:0}
.line b{font-weight:500}.line .n{text-align:center;font-size:var(--sub);color:var(--mute);font-variant-numeric:tabular-nums}
.line em{font-style:normal;font-variant-numeric:tabular-nums;font-weight:500}.line em small,.kid small{font-size:var(--fine)}
.line i{font-style:normal;font-size:var(--fine);line-height:1.35;border:1px solid var(--line);border-radius:4px;padding:0 5px;margin-left:7px;color:var(--mute)}.line .one{font-size:var(--fine);color:var(--mute);margin-left:7px}.line em i{margin:0}
.line.goal b,.line.goal em{font-weight:700}.line.goal .n{color:var(--hot);font-weight:900}.line i.need{background:var(--hot);border-color:var(--hot);color:var(--onhot);font-weight:700}
.line i.src,.key i.src{color:var(--c);border-color:color-mix(in srgb,var(--c) 55%,transparent);background:color-mix(in srgb,var(--c) 13%,transparent);font-weight:500}.key{width:940px;padding:18px 22px;background:var(--bg)}.key>div{display:grid;grid-template-columns:232px 108px 116px 1fr;align-items:center;min-height:42px;border-top:1px solid var(--line);font-size:15px}.key>.h{border:0;min-height:32px}.key i{font-style:normal;justify-self:start;font-size:14px;line-height:1.4;border:1px solid;border-radius:4px;padding:0 7px}.sw{display:flex;align-items:center;gap:6px}.sw u{width:22px;height:22px;border-radius:4px}.sw small{font-size:13px;color:var(--mute);width:66px}.lt{background:#fff;justify-self:start;padding:5px 7px;border-radius:4px;display:flex}
.kid{background:var(--soft)}.kid small{margin-left:8px}.down{transform:rotate(90deg)}
.pin{display:flex;gap:5px;align-items:center}.overlay .acts .pin.on{background:#fff;color:#48101a;border-color:#fff;font-weight:700}
.overlay footer{height:42px}
.states{display:grid;gap:22px;padding:22px;width:904px}.states .overlay{height:228px}.states .overlay h3,.states .list,.states footer{display:none}.states>p{font-weight:700;margin-bottom:-14px}`;
const now=read(speed+fire);
const how={desecrated:'褻瀆通貨，再到靈魂之井揭露',bloodmark:'血瓶換掉一條後綴',rune:'先嵌特殊符文',essence:'精髓',alloy:'合金',otherworldly:'創生之樹，或畸變的鎖骨',genesis:'創生之樹',corrupted:'瓦爾寶珠的汙染附魔',sacrifice:'奉獻寶珠'};
const plainItem={...now};
const V={
 'design-4-顏色對照':`<div class="key"><div class="h"><b>遊戲實際顏色</b><b>Kaji 深色</b><b>Kaji 淺色</b><b>依據</b></div>${Object.keys(PAIR).map(k=>`<div><span class="sw">${SRC[k][0].map(h=>`<u style="background:${h}"></u><small>${h}</small>`).join('')}</span>${srcTag(k)}<span class="lt"><i class="src" style="--c:${PAIR[k][1]}">${NAME[k]}</i></span><span>${SRC[k][1]}</span></div>`).join('')}</div>`,
 'design-1-敲到一半':overlay({item:now,verdict:'<b>繼續敲</b>，還缺生命和 1 條抗性<span>跑速 30% 已達標</span>'}),
 'design-2-釘選並展開':overlay({item:now,pinned:true,openGroup:'元素抗性',verdict:'<b>繼續敲</b>，還缺生命和 1 條抗性<span>跑速 30% 已達標</span>',footer:'已釘選，點擊不會關閉；按 Esc 或背包鍵才關'}),
 'design-3-其他狀態':`<div class="states"><p>目標都到了</p>${overlay({tone:'done',item:read(speed+life+fire+cold),verdict:'<b>可以停手</b>，跑速、生命、雙抗都有了<span>前後綴各剩 1 格</span>'})}<p>後綴滿了，但目標還沒到</p>${overlay({item:read(speed+fire+cold+chaos),verdict:'<b>繼續敲前綴</b>，只缺生命<span>後綴已滿</span>'})}<p>只按 Ctrl+C，分不出剩幾格</p>${overlay({plain:true,tone:'ask',item:plainItem,verdict:'讀到跑速和火抗，剩幾格不確定<span>按 Ctrl+Alt+C 就能算出來</span>'})}</div>`};
for(const t of 'ps')for(const g of c.grouped(pool,t,c.rows(pool,t,rec,{ilvl:82,base:now.base,present:now.mods})))if(g.rank)console.log(t,g.rank,g.group.zh,pct(g.chance));
const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
for(const [k,h] of Object.entries(COLOR)){const mix='#'+[1,3,5].map(i=>Math.round(parseInt(h.slice(i,i+2),16)*.13+parseInt('#170d0e'.slice(i,i+2),16)*.87).toString(16).padStart(2,'0')).join('');console.log(k,((lum(h)+.05)/(lum(mix)+.05)).toFixed(1))}
const font=R+'node_modules/@fontsource-variable/noto-sans-tc/index.css';
const app=await _electron.launch({args:[S+'/design/main.cjs']});const w=await app.firstWindow();
for(const [k,h] of Object.entries(V)){const f=`${S}/design/${k}.html`;writeFileSync(f,`<!doctype html><html data-view=overlay><meta charset=utf8><link rel=stylesheet href="file:///${font}"><style>${css}</style>${h}</html>`);await w.goto('file:///'+encodeURI(f));await w.evaluate(()=>document.fonts.ready);await w.waitForTimeout(300);
 console.log(k,await w.evaluate(()=>[...document.querySelectorAll('.cols')].map(e=>[e.clientHeight,e.scrollHeight,Math.max(...[...e.querySelectorAll('.list')].map(l=>l.getBoundingClientRect().bottom-e.getBoundingClientRect().bottom))])));
 await w.locator(k.includes('3')?'.states':k.includes('-4-')?'.key':'.overlay').screenshot({path:`${S}/design/${k}.png`})}
await app.close();
