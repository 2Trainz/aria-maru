// Things only the real web page does. The single-file page leaves this file out, so nothing here may be needed by the rules.
// Each part is on its own and can be deleted without breaking the others.

// ---- 1. Pause when the page is hidden (tab switched, phone locked) ----
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&running&&!game.over)$('menuBtn').click();
});

// ---- 2. Keep the screen awake while a match is running ----
let wake=null;
function keepAwake(on){
  try{
    if(on&&!wake&&navigator.wakeLock)navigator.wakeLock.request('screen').then(w=>{wake=w;w.addEventListener('release',()=>{wake=null;});},()=>{});
    if(!on&&wake){wake.release();wake=null;}
  }catch(e){}
}
setInterval(()=>keepAwake(running&&!game.over&&!document.hidden),2000);

// ---- 3. A link that opens one exact match: ?seed=12345&shape=cross&size=large&diff=lockin&ships=ledger,sunshine ----
function matchLink(){
  const o=game.opts, q=new URLSearchParams({seed:game.seed0,shape:o.shape,size:o.size,diff:o.difficulty,ships:o.personalities.join(',')});
  return location.origin+location.pathname+'?'+q.toString();
}
function openLinkedMatch(){
  const q=new URLSearchParams(location.search);
  if(!q.has('seed'))return;
  const seed=parseInt(q.get('seed'),10);if(!Number.isFinite(seed))return;
  if(SHAPES[q.get('shape')])setup.shape=q.get('shape');
  if(SIZES[q.get('size')])setup.size=q.get('size');
  if(DIFFICULTY[q.get('diff')])setup.difficulty=q.get('diff');
  const ships=(q.get('ships')||'').split(',').filter(k=>PERSONALITIES[k]).slice(0,8);
  if(ships.length)setup.personalities=ships;
  $('shapeSel').value=setup.shape;$('sizeSel').value=setup.size;$('diffSel').value=setup.difficulty;$('countSel').value=setup.personalities.length;
  botPickers();restart(seed);
  $('bText').textContent='This is a linked match: same arena, same ships, same dice. '+READY;
}

// ---- 4. Save the record as a file, and load one back ----
function saveFile(name,text){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

// ---- 5. Extra buttons, added next to "Copy the record" ----
(function(){
  const row=$('copyBtn').parentElement, msg=$('copyMsg');
  const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.addEventListener('click',fn);row.insertBefore(b,msg);return b;};
  row.style.flexWrap='wrap';
  btn('Save the record as a file',()=>{showLog();saveFile('dogfighter-record-'+game.seed0+'.json',$('log').value);msg.textContent='Saved.';});
  btn('Copy a link to this match',()=>{
    const link=matchLink();
    try{navigator.clipboard.writeText(link).then(()=>{msg.textContent='Link copied.';},()=>{$('log').value=link;msg.textContent='The link is in the box.';});}
    catch(e){$('log').value=link;msg.textContent='The link is in the box.';}
  });
})();

// ---- 6. Controller: stick or d-pad walks, A swaps crew, Start opens the menu, the shoulder buttons zoom ----
let padDir=null, padWas={};
function readPad(){
  requestAnimationFrame(readPad);
  let p=null;try{for(const q of navigator.getGamepads?navigator.getGamepads():[])if(q&&q.connected){p=q;break;}}catch(e){}
  if(!p)return;
  const b=i=>!!(p.buttons[i]&&p.buttons[i].pressed), ax=p.axes[0]||0, ay=p.axes[1]||0;
  let d=null;
  if(b(12)||ay<-0.5)d='U';else if(b(13)||ay>0.5)d='D';else if(b(14)||ax<-0.5)d='L';else if(b(15)||ax>0.5)d='R';
  if(d!==padDir){padDir=d;held=d;setInput();}                 // only speaks up when the controller changes, so it never fights the keyboard
  const once=(i,fn)=>{const now=b(i);if(now&&!padWas[i])fn();padWas[i]=now;};
  once(0,()=>{if(running)swap();else $('startBtn').click();});
  once(9,()=>{if(running)$('menuBtn').click();else $('startBtn').click();});
  once(4,()=>zoomBy(-1));once(5,()=>zoomBy(1));
}
requestAnimationFrame(readPad);

// ---- 7. Offline: keep a copy of the page's files, when served from an address (not when opened as a file) ----
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});

// ---- 8. Shared matches: each person on their own device, each with their own ship ----
// Only when this page was handed out by the table program (tools/host.js). The table is the clock and passes on
// everyone's presses; every page then plays the same rules from the same dice number, so they all see the same match.
function mark32(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function rulesMark(){return mark32([makeGame,stepGame,resultFor,botDrive,chooseJob,startJob,doJob,moveCrew,runTiles,moveShip,stepAir,crewHealth,stepBall,stepRock,splitRock,planAim,traceShot,stateOfMind,feedSources,stepPickups].map(String).join('')+JSON.stringify([TUNE,PERSONALITIES,DIFFICULTY,SHAPES,SIZES,SHIP_ROWS]));}
function fixLook(l,i){   // another person's ship look, with anything this page does not know swapped for the plain choice
  const o=Object.assign({name:''},LOOKS.plain.p);
  if(l&&typeof l==='object'){if(typeof l.name==='string')o.name=l.name.slice(0,18);for(const k of ['font','color','move','frame','extra'])if(typeof l[k]==='string'&&Object.prototype.hasOwnProperty.call(PARTS[k][1],l[k]))o[k]=l[k];}
  if(!o.name.trim()||o.name.trim().toUpperCase()==='YOU')o.name='Player '+(i+1);   // a ship nobody has named yet would read as "YOU" on everyone else's screen
  return o;
}
function netTell(m){try{if(net&&net.ws.readyState===1)net.ws.send(JSON.stringify(m));}catch(e){}}
function netSend(next){for(let i=0;i<2;i++)if(next[i]!==net.sent[i]){net.sent[i]=next[i];netTell({t:'in',c:i,m:next[i]});}}
function netPace(){const behind=net.target-game.tick;return behind>30?8:behind>6?2:1;}   // far behind (the page was hidden, or the network hiccuped): hurry
function netFeed(){   // may the next moment be played yet? If so, press what everyone pressed at this moment
  if(game.tick>=net.target)return false;
  while(net.q.length&&net.q[0][0]<=game.tick){const e=net.q.shift();if(net.inputs[e[1]])net.inputs[e[1]][e[2]]=e[3];}
  if(game.tick&&game.tick%300===0)netTell({t:'sum',n:game.tick,h:mark32(game.seed+':'+game.ships.map(s=>[s.x,s.y,s.energy,s.gunK].concat(s.crew.map(c=>c.x+'.'+c.y+'.'+Math.round(c.hp*1000))).join()).join(';'))});
  return true;
}
function netOver(){   // the shared match has ended: work out how it went for your own ship
  game.over=resultFor(game,me);net.live=false;netTell({t:'over'});
  if(net.off)setTimeout(()=>{$('bText').textContent+=' Warning: the screens fell out of step during this match, so the others may have seen it end differently.';},0);
  netDraw();
}
function netQuit(){if(!net)return;const w=net.ws;net=null;try{w.close();}catch(e){}netDraw('You left the lobby.');}
function netGo(m){   // the table says: start
  if(replay)endReplay('');
  if(tut)endTutorial(false);
  const su=m.setup||{}, keep=setup, pick=(t,k,d)=>Object.prototype.hasOwnProperty.call(t,k)?k:d;
  me=m.me|0;net.looks=(m.looks||[]).map(fixLook);net.inputs=net.looks.map(()=>[null,null]);net.q=[];net.target=0;net.sent=[null,null];net.off=false;net.live=true;
  setup={shape:pick(SHAPES,su.shape,'circle'),size:pick(SIZES,su.size,'medium'),difficulty:pick(DIFFICULTY,su.difficulty,'lockin'),
         personalities:(su.personalities||[]).filter(k=>Object.prototype.hasOwnProperty.call(PERSONALITIES,k)),humans:net.looks.length};
  restart(m.seed|0,true);setup=keep;
  running=true;closeMenu();netDraw();
  if(!full)stage.scrollIntoView({block:'start'});
}
function netJoin(code){   // sit down: at the table on this network, or at the table with this code on the internet
  if(net)return;
  if(netHow==='cloud'){code=String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);if(code.length<4){netDraw('A lobby code has at least four letters or numbers.');return;}netCode=code;}
  const at=netHow==='cloud'?TABLE_AT.replace(/^http/,'ws')+'/ws?room='+netCode:(location.protocol==='https:'?'wss://':'ws://')+location.host+'/mp/ws';
  let ws;try{ws=new WebSocket(at);}catch(e){netDraw('Could not reach the lobby.');return;}
  net={ws,you:-1,table:[],looks:[],inputs:[],q:[],target:0,sent:[null,null],live:false,off:false,busy:false,lookSent:JSON.stringify(myShip)};
  ws.onopen=()=>{netTell({t:'hello',v:rulesMark(),look:myShip});};
  ws.onmessage=ev=>{
    if(!net||net.ws!==ws)return;
    let m=null;try{m=JSON.parse(ev.data);}catch(e){}
    if(!m)return;
    if(m.t==='k'&&net.live){net.target=m.n|0;if(Array.isArray(m.e))for(const e of m.e)net.q.push(e);}
    else if(m.t==='table'){net.you=m.you|0;net.table=(m.looks||[]).map(fixLook);net.busy=!!m.live;netDraw('');}
    else if(m.t==='go')netGo(m);
    else if(m.t==='off'){net.off=true;netDraw();}
    else if(m.t==='no'){net=null;try{ws.close();}catch(e){}netDraw(String(m.why||'The lobby said no.'));}
  };
  ws.onclose=()=>{
    if(!net||net.ws!==ws)return;
    const was=net.live;net=null;
    if(was){restart();$('bTitle').textContent='Connection lost';$('bText').textContent='The shared match stopped because the connection to the lobby was lost.';}
    netDraw('The connection to the lobby was lost.');
  };
  netDraw('Joining…');
}
setInterval(()=>{   // if you change your ship's name or look while sitting at the table, tell the others
  if(!net||net.live||net.you<0)return;
  const now=JSON.stringify(myShip);if(now!==net.lookSent){net.lookSent=now;netTell({t:'look',look:myShip});}
},1500);
// Where the internet table lives. Empty until one exists; then the Together screen shows on every copy of the page.
const TABLE_SET='https://table.stazioneeki.com';
const TABLE_AT=(()=>{   // a page opened on this PC may point at a table being tried out on this PC:  ?tableat=http://localhost:8797
  try{const t=new URLSearchParams(location.search).get('tableat');if(t&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(t))return t;}catch(e){}
  return TABLE_SET;
})();
const newCode=()=>{const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let c='';for(const n of crypto.getRandomValues(new Uint8Array(5)))c+=A[n%A.length];return c;};   // no letters that look like numbers
function inviteLink(){const q=new URLSearchParams(location.search);q.delete('seed');q.delete('table');q.set('lobby',netCode);return location.origin+location.pathname+'?'+q.toString();}
let netBox=null, netWhere=[], netNote='', netHow='', netCode='';
function netDraw(note){   // the Together screen in the menu
  if(!netBox)return;
  if(note!==undefined)netNote=note;
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
  const box=el('div','setbox');netBox.textContent='';netBox.appendChild(box);
  box.appendChild(el('p','hint',netHow==='cloud'?'Each person plays on their own device and flies their own ship. One of you opens a lobby and sends the others its code or link.':'Each person plays on their own device and flies their own ship. Everyone opens this page from the same address, then joins the lobby.'));
  if(netWhere.length){
    box.appendChild(el('p','hint','On the same network, the others open:'));
    for(const u of netWhere){const p=el('p','',u);p.style.cssText='font-family:var(--mono);margin:2px 0;word-break:break-all;user-select:all';box.appendChild(p);}
  }
  const row=el('div','row');row.style.cssText='justify-content:center;flex-wrap:wrap;gap:8px';
  const btn=(label,fn)=>{const b=el('button','btn',label);b.type='button';b.addEventListener('click',fn);row.appendChild(b);return b;};
  if(!net&&netHow==='cloud'){
    btn('Open a new lobby',()=>netJoin(newCode()));
    const lab=el('label','sel','Or join one: lobby code'), inp=el('input');inp.id='netCodeIn';inp.maxLength=8;inp.autocapitalize='characters';inp.autocomplete='off';inp.spellcheck=false;inp.value=netCode;inp.style.cssText='width:9em;text-transform:uppercase;font-family:var(--mono)';
    lab.htmlFor='netCodeIn';lab.appendChild(inp);row.appendChild(lab);
    inp.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter')netJoin(inp.value);});
    btn('Join',()=>netJoin(inp.value));
  }
  else if(!net)btn('Join the lobby',()=>netJoin());
  else{
    if(netHow==='cloud'){
      const p=el('p','','Lobby code: '+netCode);p.style.cssText='font:700 18px var(--mono);margin:6px 0;user-select:all';box.appendChild(p);
      btn('Copy invite link',()=>{const link=inviteLink(), show=()=>netDraw(link);try{navigator.clipboard.writeText(link).then(()=>netDraw('Invite link copied.'),show);}catch(e){show();}});
    }
    const ol=el('ol');ol.style.cssText='margin:8px 0;padding-left:22px;text-align:left';
    net.table.forEach((l,i)=>ol.appendChild(el('li','',myLabel(l)+(i===net.you?' (you)':'')+(i===0?' — starts the match':''))));
    box.appendChild(ol);
    if(net.live)box.appendChild(el('p','hint','A shared match is running.'));
    else if(net.busy)box.appendChild(el('p','hint','A match is being played right now. You are in for the next one.'));
    else if(net.you===0){
      if(net.table.length<2)box.appendChild(el('p','hint','Waiting for someone else to join.'));
      else{
        const lab=el('label','hint'), cb=el('input');cb.type='checkbox';cb.id='netOnly';cb.checked=netOnly;cb.addEventListener('change',()=>{netOnly=cb.checked;});
        lab.appendChild(cb);lab.appendChild(document.createTextNode(' Only people: leave out the game\u2019s own ships'));lab.style.display='block';box.appendChild(lab);
        box.appendChild(el('p','hint','The arena, the difficulty and the other ships come from your Match screen.'));
        btn('Start the shared match',()=>netTell({t:'start',seed:newSeed(),setup:{shape:setup.shape,size:setup.size,difficulty:setup.difficulty,personalities:netOnly?[]:setup.personalities}}));
      }
    }
    else if(net.you>0)box.appendChild(el('p','hint','Waiting for '+myLabel(net.table[0]||null)+' to start the match.'));
    btn('Leave the lobby',netQuit);
  }
  box.appendChild(row);
  const msg=el('p','hint',net&&net.off?'Warning: the screens fell out of step during this match.':netNote);msg.setAttribute('aria-live','polite');box.appendChild(msg);
}
let netOnly=false;
function netPane(how){   // add the Together screen to the menu
  if(netBox)return;
  netHow=how;
  netBox=document.createElement('div');netBox.className='pane';netBox.id='pane-net';netBox.hidden=true;
  $('pane-records').after(netBox);
  PANES.net='Together';
  const t=document.createElement('button');t.type='button';t.className='chip';t.dataset.p='net';t.textContent='Together';t.setAttribute('aria-pressed','false');
  t.addEventListener('click',()=>showPane('net'));$('menuTabs').appendChild(t);
  netDraw();
  if(how==='cloud'){   // opened from an invite link: show the Together screen with the code filled in
    const qs=new URLSearchParams(location.search), c=(qs.get('lobby')||qs.get('table')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
    if(c.length>=4){netCode=c;showPane('net');netDraw('You were invited to lobby '+c+'. Press Join to enter.');}
  }
}
const netCloud=()=>{if(TABLE_AT)netPane('cloud');};
if(location.port&&location.protocol.startsWith('http'))fetch('mp/hello',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{
  if(!j||!j.table){netCloud();return;}                       // this page did not come from a table on this network
  netWhere=Array.isArray(j.addresses)?j.addresses.filter(u=>typeof u==='string').slice(0,4):[];
  netPane('home');
}).catch(netCloud);
else netCloud();

openLinkedMatch();
