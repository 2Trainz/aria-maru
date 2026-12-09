// Records, replays, the tutorial and changing keys. None of this touches the rules.

// ================= Records, kept on this device =================
// streak, bestStreak, found, rocks and own were added later; extraFrom = how many matches were already finished when they began counting
const REC_NEW=()=>({played:0,won:0,lost:0,drawn:0,fastestWin:0,longest:0,shots:0,landed:0,downed:0,fixes:0,streak:0,bestStreak:0,found:0,rocks:0,own:0,extraFrom:0,byDiff:{},last:[]});
let recs=REC_NEW();
try{const r=JSON.parse(localStorage.getItem('dogfighter.records'));if(r&&typeof r.played==='number'){recs=Object.assign(REC_NEW(),r);if(typeof r.extraFrom!=='number')recs.extraFrom=r.played;}}catch(e){}
function saveRecs(){try{localStorage.setItem('dogfighter.records',JSON.stringify(recs));}catch(e){}}
function matchDone(){   // called once when a real match ends
  if(tut||replay)return;
  const s=game.ships[me].stats, r=game.over, d=game.opts.difficulty;
  recs.played++;recs[r==='won'?'won':r==='lost'?'lost':'drawn']++;
  if(r==='won'&&(!recs.fastestWin||game.tick<recs.fastestWin))recs.fastestWin=game.tick;
  if(game.tick>recs.longest)recs.longest=game.tick;
  recs.shots+=s.shots;recs.landed+=s.landed;recs.downed+=s.downed;recs.fixes+=s.fixes;
  if(r==='won'){recs.streak++;if(recs.streak>recs.bestStreak)recs.bestStreak=recs.streak;}else recs.streak=0;   // anything but a win ends the run
  recs.found+=s.found;recs.rocks+=s.rocks;recs.own+=s.own;
  const bd=recs.byDiff[d]||(recs.byDiff[d]={played:0,won:0});bd.played++;if(r==='won')bd.won++;
  recs.last.unshift({r,t:game.tick,d,n:game.ships.length-1,a:game.opts.shape+' '+game.opts.size,at:Date.now()});
  recs.last.length=Math.min(recs.last.length,10);
  saveRecs();
}
function drawRecords(){
  const box=$('recBox');box.textContent='';
  const grid=document.createElement('div');grid.className='recgrid';
  const cell=(big,small)=>{const d=document.createElement('div'),b=document.createElement('b'),sp=document.createElement('span');b.textContent=big;sp.textContent=small;d.appendChild(b);d.appendChild(sp);grid.appendChild(d);};
  cell(recs.played,'matches finished');cell(recs.won,'won');cell(recs.lost,'lost');cell(recs.drawn,'nobody won');
  cell(recs.fastestWin?clock(recs.fastestWin):'none yet','fastest win');cell(recs.longest?clock(recs.longest):'none yet','longest match');
  cell(recs.shots?Math.round(100*recs.landed/recs.shots)+'%':'none yet','shots that landed');cell(recs.downed,'crew downed');cell(recs.fixes,'fixes made');
  cell(recs.streak,'wins in a row now');cell(recs.bestStreak,'best run of wins');
  cell(recs.found,'energy found');cell(recs.rocks,'asteroids hit');cell(recs.own,'own shots that hit your ship');
  for(const k in DIFFICULTY){const b=recs.byDiff[k];if(b)cell(b.won+' of '+b.played,'won on '+DIFFICULTY[k].name);}
  box.appendChild(grid);
  if(recs.extraFrom>0){const p=document.createElement('p');p.className='hint';p.textContent='Runs of wins, energy found, asteroids hit and own shots were added later. They leave out your first '+recs.extraFrom+(recs.extraFrom===1?' match.':' matches.');box.appendChild(p);}
  if(recs.last.length){
    const ul=document.createElement('ul');ul.className='reclast';
    for(const m of recs.last){const li=document.createElement('li');
      li.textContent=(m.r==='won'?'Won':m.r==='lost'?'Lost':'Nobody won')+' in '+clock(m.t)+', against '+m.n+(m.n===1?' ship':' ships')+', '+(DIFFICULTY[m.d]?DIFFICULTY[m.d].name:m.d)+', '+m.a+', '+new Date(m.at).toLocaleDateString();
      ul.appendChild(li);}
    box.appendChild(ul);
  }
}
let clearArmed=0;
$('recClear').addEventListener('click',()=>{     // two taps, so one slip does not wipe them
  if(Date.now()-clearArmed<4000){recs=REC_NEW();saveRecs();drawRecords();$('recClear').textContent='Clear my records';clearArmed=0;}
  else{clearArmed=Date.now();$('recClear').textContent='Tap again to clear';setTimeout(()=>{if(clearArmed){clearArmed=0;$('recClear').textContent='Clear my records';}},4000);}
});

// ================= Replays =================
// A record holds the dice seed, the setup and every button change with its tick. Playing those back through the same rules gives the same match.
function watchRecord(rec){
  if(!rec||typeof rec.seed!=='number'||!Array.isArray(rec.inputs)||!rec.setup)return false;
  if(net&&net.live)netQuit();me=0;                           // watching a replay leaves a shared match
  replay={rec,i:0,speed:1,keep:setup};
  setup={shape:rec.setup.shape,size:rec.setup.size,difficulty:rec.setup.difficulty,personalities:(rec.setup.personalities||[]).filter(k=>PERSONALITIES[k])};
  game=makeGame(rec.seed,setup);
  $('hud').textContent='';stood={};record=[];inputs=[null,null];held=null;active=0;acc=0;cam=null;resize();
  running=true;$('banner').hidden=true;$('controls').hidden=true;$('rbar').hidden=false;$('rSpeed').textContent='Speed 1x';
  if(!full)stage.scrollIntoView({block:'start'});
  return true;
}
function feedReplay(){   // press what the record pressed at this tick; false when the record has nothing left
  const q=replay.rec.inputs;
  while(replay.i<q.length&&q[replay.i][0]<=game.tick){const e=q[replay.i++];inputs[e[1]]=e[2]==='-'?null:e[2];if(e[2]!=='-')active=e[1];}
  if(!replay.rec.result&&replay.rec.ticks&&game.tick>=replay.rec.ticks){endReplay('That is where the record stops: the match was not finished.');return false;}
  return true;
}
function replayOver(){
  const r=replay.rec, same=game.over===r.result&&(!r.ticks||game.tick===r.ticks);
  endReplay(same?'The replay ended exactly as the original did.':'The replay ended differently from the original, so this record is probably from an older version of the rules.');
}
function endReplay(msg){
  setup=replay.keep;replay=null;$('rbar').hidden=true;
  restart();$('bTitle').textContent='Replay over';$('bText').textContent=msg;
}
$('rStop').addEventListener('click',()=>endReplay('Replay stopped.'));
$('rSpeed').addEventListener('click',()=>{replay.speed=replay.speed>=8?1:replay.speed*2;$('rSpeed').textContent='Speed '+replay.speed+'x';});
$('rIn').addEventListener('click',()=>zoomBy(1));$('rOut').addEventListener('click',()=>zoomBy(-1));
setInterval(()=>{if(replay)$('rTime').textContent='Replay '+clock(game.tick)+(replay.rec.ticks?' / '+clock(replay.rec.ticks):'');},250);
function readRecord(text){try{return JSON.parse(text);}catch(e){return null;}}
$('replayBtn').addEventListener('click',()=>{showLog();watchRecord(readRecord($('log').value));});
$('watchBtn').addEventListener('click',()=>{
  if(!watchRecord(readRecord($('log').value)))$('copyMsg').textContent='That is not a match record. Paste a whole record into the box first.';
});
$('recFile').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{if(!watchRecord(readRecord(String(rd.result))))$('copyMsg').textContent='That file is not a match record.';};
  rd.readAsText(f);e.target.value='';
});

// ================= Tutorial =================
// Each step waits for you to do the thing on a real ship. was = how things stood when the step began.
const TUT=[
  {t:'Hold a direction. The crew member with the bright ring walks one tile at a time.', ok:(s,was)=>s.crew.some((c,i)=>Math.abs(c.x-was.crew[i][0])+Math.abs(c.y-was.crew[i][1])>=2)},
  {t:'Now walk onto one of the four triangle tiles and stay there. The whole ship flies that way.', ok:(s,was)=>Math.abs(s.x-was.x)+Math.abs(s.y-was.y)>=2},
  {t:'You have two crew. Press Swap crew (or Space) to control the other one.', ok:(s,was)=>active!==was.active},
  {t:'The gun is in the middle. Stand on a curved arrow above it to turn the gun.', ok:(s,was)=>s.gunK!==was.gunK},
  {t:'Stand on the dot below the gun to fire. Each shot costs one energy.', ok:(s,was)=>s.stats.shots>was.shots},
  {t:'When a shot breaks your wall, air leaks out and thin air hurts your crew. Walk into the damaged wall and keep pushing to fix it. The O2 tile refills air. Both cost energy.'},
  {t:'Energy drifts out of the wells, the green rings on the small map. Fly over a unit to pick it up. Last ship with crew standing wins.'}
];
function tutSnap(){const s=game.ships[0];return {crew:s.crew.map(c=>[c.x,c.y]),x:s.x,y:s.y,active,gunK:s.gunK,shots:s.stats.shots};}
function tutShow(){
  const st=TUT[tut.step];
  $('tutStep').textContent=(tut.step+1)+' of '+TUT.length+':';$('tutText').textContent=st.t;
  $('tutNext').hidden=!!st.ok;$('tutNext').textContent=tut.step===TUT.length-1?'Finish':'Next';
  tut.was=tutSnap();
}
function startTutorial(){
  tut={step:0,keep:setup,seed:0,was:null};
  setup={shape:'circle',size:'medium',difficulty:'free',personalities:['drifter']};   // one gentle opponent
  restart();tut.seed=game.seed0;
  running=true;closeMenu();$('tutBox').hidden=false;tutShow();
  if(!full)stage.scrollIntoView({block:'start'});
}
function endTutorial(again){   // again: go back to the Ready screen with your own match settings
  const keep=tut.keep;tut=null;$('tutBox').hidden=true;setup=keep;
  try{localStorage.setItem('dogfighter.tutDone','1');}catch(e){}
  $('tutBtn').textContent='Tutorial';
  if(again){restart();$('bText').textContent='That is everything. Press Start for a real match.';}
}
function tutStepOn(){if(tut.step>=TUT.length-1)endTutorial(true);else{tut.step++;tutShow();sfx('pickup');}}
$('tutBtn').addEventListener('click',startTutorial);
$('tutNext').addEventListener('click',()=>{if(tut)tutStepOn();});
$('tutEnd').addEventListener('click',()=>{if(tut)endTutorial(true);});
setInterval(()=>{
  if(!tut)return;
  if(game.seed0!==tut.seed){endTutorial(false);return;}                 // a different match was started from the menu
  if(game.over){const keep=tut.keep;tut=null;$('tutBox').hidden=true;setup=keep;return;}   // the practice match ended on its own
  const st=TUT[tut.step];
  if(running&&st.ok&&st.ok(game.ships[0],tut.was))tutStepOn();
},150);
try{if(!localStorage.getItem('dogfighter.tutDone'))$('tutBtn').textContent='Tutorial (start here)';}catch(e){}

// ================= Changing keys =================
const KEY_LABEL={U:'Walk up',D:'Walk down',L:'Walk left',R:'Walk right',swap:'Swap crew',menu:'Menu',full:'Full screen',zin:'Zoom in',zout:'Zoom out'};
const showKey=k=>k===' '?'Space':k.replace('Arrow','')+(k.startsWith('Arrow')?' arrow':'');
function drawKeys(){
  const box=$('keyList');box.textContent='';
  for(const a in KEY_LABEL){
    const lab=document.createElement('span'),b=document.createElement('button');lab.textContent=KEY_LABEL[a];
    b.type='button';b.className='btn';b.textContent=rebinding===a?'Press a key':(BIND[a].map(showKey).join(' or ')||'none');
    if(rebinding===a)b.classList.add('wait');
    b.addEventListener('click',()=>{rebinding=rebinding===a?null:a;drawKeys();});
    box.appendChild(lab);box.appendChild(b);
  }
}
function setKey(action,key){   // the pressed key now does this one thing, and nothing else
  rebinding=null;
  for(const a in BIND)BIND[a]=BIND[a].filter(k=>k!==key);
  BIND[action]=[key];
  try{localStorage.setItem('dogfighter.keys',JSON.stringify(BIND));}catch(e){}
  drawKeys();
}
$('keyReset').addEventListener('click',()=>{BIND=JSON.parse(JSON.stringify(KEY_DEFAULT));rebinding=null;try{localStorage.removeItem('dogfighter.keys');}catch(e){}drawKeys();});
