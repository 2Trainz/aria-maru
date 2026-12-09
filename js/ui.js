function setInput(){
  if(replay)return;                                          // a replay is driven by its record, not by you
  const next=[null,null];next[active]=held;
  if(net&&net.live){netSend(next);return;}                   // in a shared match your presses go to the table, and come back with everyone else's
  for(let i=0;i<2;i++)if(next[i]!==inputs[i]&&record.length<6000)record.push([game.tick,i,next[i]||'-']);
  inputs=next;
}
function tally(){
  const s=game.ships[me];
  for(const cr of s.crew){if(cr.hp<=0)continue;const k=cr.push>0?'patching':(cellAt(s,cr.x,cr.y).cmd||'floor');stood[k]=(stood[k]||0)+1;}
}
function showLog(){if(replay||game.opts.humans)return;$('log').value=JSON.stringify({game:'dogfighter-base',v:7,seed:game.seed0,setup:game.opts,ticks:game.tick,stoodTicks:stood,result:game.over,stats:game.ships.map(s=>s.stats),ship:myShip,inputs:record});}
function clock(ticks){const s=Math.floor(ticks/60);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function showStats(){   // one card per ship, best finish first
  const box=$('stats');box.textContent='';box.hidden=!game.tick;
  if(!game.tick)return;
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
  if(game.over)box.appendChild(ticket(el));
  box.appendChild(el('h3','',game.over?'How it went, '+clock(game.tick):'So far, '+clock(game.tick)));
  const order=game.ships.map((q,i)=>i).sort((a,b)=>(game.ships[b].stats.outAt||1e9)-(game.ships[a].stats.outAt||1e9));
  const PLACE=['1st','2nd','3rd','4th','5th','6th','7th','8th','9th'];
  order.forEach((si,n)=>{
    const st=game.ships[si].stats, card=el('div','scard'), who=el('div','who');
    card.style.borderLeftColor=shipTints(game)[si].css;
    who.appendChild(el('div','',(game.over?PLACE[n]+'  ':'')+shipLabel(game,si)));
    who.appendChild(el('span','',st.outAt?'out at '+clock(st.outAt):game.over?'still flying':'flying'));
    card.appendChild(who);
    const figs=el('div','figs');
    [[st.shots,'shots'],[st.landed,'landed'],[st.downed,'crew downed'],[st.found,'energy found'],[st.fixes,'fixes'],[st.air,'air refills']].forEach(([v,l])=>{const f=el('div','fig');f.appendChild(el('b','',v));f.appendChild(el('i','',l));figs.appendChild(f);});
    card.appendChild(figs);
    const acc=el('div','acc'), u=el('u');u.style.width=(st.shots?Math.round(100*st.landed/st.shots):0)+'%';acc.appendChild(u);acc.setAttribute('role','img');acc.setAttribute('aria-label','Share of shots that landed');card.appendChild(acc);
    const extra=[];if(st.holes)extra.push(st.holes+' holes made');if(st.rocks)extra.push(st.rocks+' asteroids hit');if(st.own)extra.push('hit itself '+st.own+' times');
    card.appendChild(el('div','note','Yellow bar: share of shots that landed.'+(extra.length?' Also: '+extra.join(', ')+'.':'')));
    box.appendChild(card);
  });
}
let done={g:null,at:0};   // the finished match the ticket is for, and when it ended
function ticket(el){   // a stub for a finished match: how it ended, where, against whom, and the dice number that started it
  if(done.g!==game)done={g:game,at:Date.now()};
  const o=game.opts, logo=document.querySelector('.logo'), t=el('div','ticket '+(game.over==='won'?'won':game.over==='lost'?'lost':'draw'));
  t.setAttribute('role','group');t.setAttribute('aria-label','Ticket for this match');
  const head=el('div','thead');
  head.appendChild(el('span','',(logo?logo.textContent+' ':'')+'ticket'));
  head.appendChild(el('span','',new Date(done.at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})));
  t.appendChild(head);
  const res=el('div','tres');
  res.appendChild(el('b','',game.over==='won'?'Won':game.over==='lost'?'Lost':'Nobody won'));res.appendChild(el('span','','in '+clock(game.tick)));
  t.appendChild(res);
  const row=(into,label,node,cls)=>{const r=el('div','trow'+(cls?' '+cls:''));r.appendChild(el('i','',label));r.appendChild(node);into.appendChild(r);};
  row(t,'Ship',el('span','',myLabel()));
  row(t,'Arena',el('span','',SHAPES[o.shape].name+', '+SIZES[o.size].name));
  row(t,'Difficulty',el('span','',DIFFICULTY[o.difficulty].name));
  const foes=el('span','foes');
  game.ships.forEach((s,si)=>{
    if(si===me)return;
    const f=el('span','foe'), dot=el('u');dot.style.background=shipTints(game)[si].css;
    f.appendChild(dot);f.appendChild(document.createTextNode(shipLabel(game,si)));foes.appendChild(f);
  });
  row(t,'Against',foes,'wide');   // the names get the full width, so a long list stays short
  const stub=el('div','tstub');
  row(stub,'Dice number',el('span','num',game.seed0));
  if(typeof matchLink==='function'&&!game.opts.humans){   // only the web page can open a match from a link, and only a match against the game's own ships
    const line=el('div','tlink'), b=el('button','btn','Copy match link'), msg=el('span');
    b.type='button';msg.setAttribute('aria-live','polite');
    b.addEventListener('click',()=>{
      const link=matchLink(), show=()=>{msg.textContent=link;};          // if copying is not allowed, show the link so it can be picked up by hand
      try{navigator.clipboard.writeText(link).then(()=>{msg.textContent='Link copied.';},show);}catch(e){show();}
    });
    line.appendChild(b);line.appendChild(msg);stub.appendChild(line);
  }
  t.appendChild(stub);
  return t;
}
function openMenu(title,text,btn){showPane('play');$('replayBtn').hidden=!(game.over&&!replay&&!game.opts.humans);$('bTitle').textContent=title;$('bText').textContent=text;$('startBtn').textContent=btn;showStats();$('banner').hidden=false;$('controls').hidden=true;}
function closeMenu(){$('banner').hidden=true;$('controls').hidden=false;}
const PANES={play:'Play',match:'Match',ship:'Ship',settings:'Settings',records:'Records'};   // the menu's screens
function showPane(k){
  for(const p in PANES)$('pane-'+p).hidden=p!==k;
  for(const t of $('menuTabs').children)t.setAttribute('aria-pressed',t.dataset.p===k);
  if(k==='records'&&typeof drawRecords==='function')drawRecords();
  if(k==='settings'&&typeof drawKeys==='function')drawKeys();
}
for(const p in PANES){const t=document.createElement('button');t.type='button';t.className='chip';t.dataset.p=p;t.textContent=PANES[p];t.addEventListener('click',()=>showPane(p));$('menuTabs').appendChild(t);}
function loop(t){
  const dt=Math.min(0.1,(t-lastT)/1000||0);lastT=t;
  if(running&&!game.over){
    const shared=net&&net.live, fast=replay?replay.speed:shared?netPace():1;   // a replay can run faster than real time; a shared match hurries only to catch up
    acc+=dt*fast;let n=0;
    while(acc>=TICK&&n++<6*fast){
      if(replay&&!feedReplay())break;                        // the record presses the buttons; false means the record has run out
      if(shared&&!netFeed()){acc=0;break;}                   // the table has not said the next moment may be played yet
      stepGame(game,shared?net.inputs:inputs);tally();acc-=TICK;
    }
    if(replay){if(game.over)replayOver();}
    else if(game.over){
      running=false;if(shared)netOver();showLog();
      if(typeof matchDone==='function'&&!shared)matchDone();   // Records count matches against the game's own ships only
      openMenu(game.over==='won'?'You win':game.over==='lost'?'You lose':'Nobody wins',game.over==='won'?'Every other ship is out.':game.over==='lost'?'Both your crew are down.':'Every crew went down together.','Play again');
    }
  }
  draw(dt);hud();
  if(frame%30===1)showLog();
  requestAnimationFrame(loop);
}
const READY='Your ship is the white one. The small map in the corner shows the whole arena.';
function restart(seed,shared){
  if(shared!==true){if(net&&net.live)netQuit();me=0;}        // starting anything else leaves a shared match
  game=makeGame(typeof seed==='number'?seed:newSeed(),setup);   // a given seed replays one exact match
  $('hud').textContent='';stood={};record=[];inputs=[null,null];held=null;active=0;acc=0;cam=null;running=false;resize();openMenu('Ready',READY,'Start');showLog();}
$('startBtn').addEventListener('click',()=>{
  if(game.over)restart();
  running=true;closeMenu();
  if(!full)stage.scrollIntoView({block:'start'});
});
$('menuBtn').addEventListener('click',()=>{if(game.over||replay)return;
  if(net&&net.live){openMenu('Shared match','The match keeps going while this is open. Starting a new match here leaves it.','Back to the match');return;}
  running=false;openMenu('Paused','Nothing moves while this is open. Changing a setting starts a new match.','Carry on');});
$('restartBtn').addEventListener('click',restart);

function setFull(on){   // fill the screen; also ask the browser for true full screen, which some phones and app views refuse
  full=on;stage.classList.toggle('full',on);document.documentElement.style.overflow=on?'hidden':'';
  $('fullBtn').textContent=$('fullBtn2').textContent=on?'Exit full screen':'Full screen';
  try{
    if(on){const req=stage.requestFullscreen||stage.webkitRequestFullscreen;if(req){const r=req.call(stage);if(r&&r.catch)r.catch(()=>{});}}
    else if(document.fullscreenElement||document.webkitFullscreenElement){const ex=document.exitFullscreen||document.webkitExitFullscreen;const r=ex.call(document);if(r&&r.catch)r.catch(()=>{});}
  }catch(e){}
  resize();setTimeout(resize,250);
}
let wasReal=false;
function fsChange(){const now=!!(document.fullscreenElement||document.webkitFullscreenElement);if(wasReal&&!now&&full)setFull(false);wasReal=now;resize();}
document.addEventListener('fullscreenchange',fsChange);document.addEventListener('webkitfullscreenchange',fsChange);
$('fullBtn').addEventListener('click',()=>setFull(!full));
$('fullBtn2').addEventListener('click',()=>setFull(!full));
function zoomBy(d){   // + is one step closer, − one step further out; the furthest step shows the whole arena
  const z=Math.max(0,Math.min(ZOOMS.length-1,zoom+d));if(z===zoom)return;
  zoom=z;cam=null;try{localStorage.setItem('dogfighter.zoom2',String(zoom));}catch(e){}resize();
}
$('zoomIn').addEventListener('click',()=>zoomBy(1));$('zoomOut').addEventListener('click',()=>zoomBy(-1));

function fill(sel,table,value){for(const k in table){const o=document.createElement('option');o.value=k;o.textContent=table[k].name;sel.appendChild(o);}sel.value=value;}
function botPickers(){
  const box=$('botSels');box.textContent='';
  setup.personalities.forEach((kind,n)=>{
    const lab=document.createElement('label'), sel=document.createElement('select');
    lab.className='sel';lab.htmlFor=sel.id='botSel'+n;lab.textContent='Other ship '+(n+1);lab.style.borderLeft='4px solid var(--'+TEAM[n+1]+')';lab.style.paddingLeft='6px';
    fill(sel,PERSONALITIES,kind);
    sel.addEventListener('change',e=>{setup.personalities[n]=e.target.value;tintPickers();restart();});
    lab.appendChild(sel);box.appendChild(lab);
  });
  tintPickers();
}
function tintPickers(){   // each picker's stripe is the colour that ship will fly in
  const tints=tintsFor([null].concat(setup.personalities));
  setup.personalities.forEach((kind,n)=>{const sel=$('botSel'+n);if(sel)sel.parentElement.style.borderLeftColor=tints[n+1].css;});
}
fill($('shapeSel'),SHAPES,setup.shape);fill($('sizeSel'),SIZES,setup.size);fill($('diffSel'),DIFFICULTY,setup.difficulty);
$('diffSel').addEventListener('change',e=>{setup.difficulty=e.target.value;restart();});
let partTab='look';
function drawParts(){   // the tabs (one per part) and the choices for the open tab
  const tabs=$('partTabs'),opts=$('partOpts');tabs.textContent='';opts.textContent='';
  for(const k in PARTS){
    const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=PARTS[k][0];b.setAttribute('aria-pressed',k===partTab);
    b.addEventListener('click',()=>{partTab=k;drawParts();});tabs.appendChild(b);
  }
  const set=PARTS[partTab][1];
  for(const k in set){
    const o=set[k],b=document.createElement('button');b.type='button';b.className='chip';
    const on=partTab==='look'?['font','color','move','frame','extra'].every(q=>myShip[q]===o.p[q]):myShip[partTab]===k;
    b.setAttribute('aria-pressed',on);
    if(partTab==='color'){const sw=document.createElement('i');sw.style.background=o.sw||o.base;b.appendChild(sw);}
    b.appendChild(document.createTextNode(o.n));
    const f=partTab==='font'?o:partTab==='look'?FONTS[o.p.font]:null;
    if(f){b.style.font=f.f.replace('#','15');}
    if(partTab==='look')b.style.color=COLORS[o.p.color].base;
    b.addEventListener('click',()=>{if(partTab==='look')Object.assign(myShip,o.p);else myShip[partTab]=k;shipChanged();});
    opts.appendChild(b);
  }
}
function saveShip(){try{localStorage.setItem('dogfighter.ship',JSON.stringify(myShip));}catch(e){}}
function shipChanged(){   // repaint everything that shows your name, and remember it for next time
  $('nameIn').value=myShip.name;$('hud').textContent='';showStats();drawParts();saveShip();
}
$('nameIn').addEventListener('input',e=>{myShip.name=e.target.value.slice(0,18);$('hud').textContent='';saveShip();});
const pickOne=a=>a[Math.floor(Math.random()*a.length)];
$('rollBtn').addEventListener('click',()=>{myShip.name=pickOne(NAME_A)+' '+pickOne(NAME_B);shipChanged();});
$('mixBtn').addEventListener('click',()=>{for(const k of ['font','color','move','frame','extra'])myShip[k]=pickOne(Object.keys(PARTS[k][1]));shipChanged();});
function drawPrev(){   // the small live picture of your deck in the menu
  const cv=$('prev');if(!cv||cv.offsetParent===null||!game)return;
  const c=24,m=5,S=7*c+2*m,dpr=Math.min(2,window.devicePixelRatio||1);
  if(cv.width!==Math.round(S*dpr)){cv.width=cv.height=Math.round(S*dpr);cv.style.width=cv.style.height=S+'px';}
  const g=cv.getContext('2d'),real=game.ships[me],sh=Object.create(real);sh.x=0;sh.y=0;
  g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#4da3ff';g.fillRect(0,0,S,S);g.fillStyle='#18212c';g.fillRect(m,m,7*c,7*c);g.translate(m-c,m-c);   // just the floor, with a thin rim of hull
  g.fillStyle='#e6ecf2';g.fillRect(real.gun.x*c,real.gun.y*c,c,c);
  try{deckPaint(g,sh,me,v=>v*c,v=>v*c,c,performance.now()/1000);}catch(e){}
}
setInterval(drawPrev,50);
shipChanged();
for(let n=1;n<=8;n++){const o=document.createElement('option');o.value=n;o.textContent=String(n);$('countSel').appendChild(o);}
$('countSel').value=setup.personalities.length;
$('shapeSel').addEventListener('change',e=>{setup.shape=e.target.value;restart();});
$('sizeSel').addEventListener('change',e=>{setup.size=e.target.value;restart();});
$('countSel').addEventListener('change',e=>{
  const n=+e.target.value;
  while(setup.personalities.length<n)setup.personalities.push('drifter');
  setup.personalities.length=n;
  botPickers();restart();
});
botPickers();

function swap(){active=1-active;setInput();}
$('swapBtn').addEventListener('click',swap);
try{if(localStorage.getItem('dogfighter.padRight')==='1')$('controls').classList.add('flip');}catch(e){}
$('sideBtn').addEventListener('click',()=>{const f=$('controls').classList.toggle('flip');try{localStorage.setItem('dogfighter.padRight',f?'1':'0');}catch(e){}});
document.querySelectorAll('.pad button[data-d]').forEach(b=>{
  const up=()=>{if(held===b.dataset.d){held=null;setInput();}b.classList.remove('held');};
  b.addEventListener('pointerdown',e=>{e.preventDefault();try{b.setPointerCapture(e.pointerId);}catch(x){}held=b.dataset.d;setInput();b.classList.add('held');});
  b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);
  b.addEventListener('contextmenu',e=>e.preventDefault());
});
const KEY_DEFAULT={U:['ArrowUp','w'],D:['ArrowDown','s'],L:['ArrowLeft','a'],R:['ArrowRight','d'],swap:[' '],menu:['Escape'],full:['f'],zin:['+','='],zout:['-','_']};
let BIND=JSON.parse(JSON.stringify(KEY_DEFAULT)), rebinding=null;   // which keys do what; changed in Settings
try{const k=JSON.parse(localStorage.getItem('dogfighter.keys'));for(const a in BIND)if(k&&Array.isArray(k[a])&&k[a].every(x=>typeof x==='string'))BIND[a]=k[a];}catch(e){}
const keyName=k=>k.length===1?k.toLowerCase():k;
function keyAct(key){const k=keyName(key);for(const a in BIND)if(BIND[a].includes(k))return a;return null;}
addEventListener('keydown',e=>{
  if(rebinding){e.preventDefault();setKey(rebinding,keyName(e.key));return;}
  const tag=e.target.tagName;
  if(tag==='TEXTAREA'||tag==='SELECT'||(tag==='INPUT'&&e.target.type!=='range'&&e.target.type!=='checkbox'))return;
  const a=keyAct(e.key);if(!a)return;
  if(a==='swap'){e.preventDefault();if(!e.repeat)swap();return;}
  if(a==='menu'){if(running)$('menuBtn').click();return;}
  if(a==='full'){if(!e.repeat)setFull(!full);return;}
  if(a==='zin'){zoomBy(1);return;}
  if(a==='zout'){zoomBy(-1);return;}
  e.preventDefault();if(held!==a){held=a;setInput();}
});
addEventListener('keyup',e=>{const a=keyAct(e.key);if(DIR[a]&&held===a){held=null;setInput();}});
addEventListener('blur',()=>{held=null;setInput();});
$('copyBtn').addEventListener('click',()=>{
  showLog();const t=$('log');
  const done=()=>{$('copyMsg').textContent='Copied.';};
  const manual=()=>{t.focus();t.select();$('copyMsg').textContent='Selected. Use Copy from the menu.';};
  try{navigator.clipboard.writeText(t.value).then(done,manual);}catch(e){manual();}
});
addEventListener('resize',resize);
openMenu('Ready',READY,'Start');hud();resize();readColors();showLog();requestAnimationFrame(loop);
