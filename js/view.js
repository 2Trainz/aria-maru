const ZOOMS=[{fit:true},{k:0.45},{k:0.6},{k:0.8},{k:1},{k:1.25},{k:1.6},{k:2}];   // from the whole arena on screen, step by step in to very close
let zoom=4;
try{const z=+localStorage.getItem('dogfighter.zoom2');if(z>=0&&z<ZOOMS.length&&localStorage.getItem('dogfighter.zoom2')!==null)zoom=z;}catch(e){}
let stood={}, game=makeGame(newSeed(),setup), running=false, active=0, held=null, inputs=[null,null], record=[];
let replay=null, tut=null;                                   // set while a replay or the tutorial is running
let cell=14, dpr=1, col={}, lastT=0, acc=0, frame=0, cam=null, W=320, H=480, full=false;

const RULES=[
  ['Air moves between open cells a fifth of the difference at a time. Outside the ship counts as zero, and air leaks to it at half that speed.',[stepAir]],
  ['A crew member loses health while the air where they stand is under the threshold.',[crewHealth]],
  ['Crew walk one tile at a time. Walls, the gun and other crew block them.',[moveCrew]],
  ['Pushing against a cracked or holed wall for long enough fixes it fully, for one energy.',[patchPush]],
  ['A tile does its job while anyone stands on it, alive or not, with a short wait between repeats. Move presses add up: two different ones go diagonally, opposite ones cancel. Firing and the O2 tile each spend one energy.',[runTiles,restoreAir]],
  ['Walking into a body and holding for as long as a wall fix slides it one tile, for no energy. It cannot go through a wall.',[moveCrew,bodyPush]],
  ['Energy comes from wells: half as many as there are ships, rounded up, spread about at random. Wells start empty and give one unit every 4 seconds all match long. Each well creeps towards the middle of the arena and gets there after 6 minutes. Each unit drifts off at a random angle, very slowly, and slower the further it gets. A ship that touches a unit takes it unless it is full.',[placeSources,feedSources,spawnPickup,stepPickups,collectPickups]],
  ['The arena is a circle, a shape with flat walls, or an X made of two crossed bars, in five sizes. One piece of code handles bouncing and staying inside for all of them.',[makeArena,edgesHit,fitsArena,bounceInArena,'const SHAPES = '+JSON.stringify(SHAPES,null,2),'const SIZES = '+JSON.stringify(SIZES,null,2)]],
  ['Setting up a game: ships are spaced evenly round a ring with you at the bottom, asteroids in the middle, energy scattered about.',[makeGame]],
  ['A ship moves one tile at a time. It cannot leave the arena or overlap another ship.',[moveShip]],
  ['The gun sits in the middle and points in one of twelve directions, 30° apart.',[gunDir,fireGun]],
  ['A shot bounces off the arena\'s edge, is used up on an asteroid, and takes one health off the first wall it meets. One that gets inside through a hole kills the crew member it reaches.',[stepBall,bounceInArena]],
  ['Asteroids start as a few big slow ones around the middle. They bounce off the edge and off ships, and split in two when shot.',[stepRock,splitRock]],
  ['The other ship is one player with one pair of hands. They move one crew member at a time, swapping takes a moment, and they only rethink every so often.',[botDrive]],
  ['A personality is a table of how hard each kind of job pulls: fixing holes, breathing, backing off, mending cracks, gathering energy, aiming, lining up, shooting, wandering. It also says which ship they go after and a few traits of character. The strongest pull right now is the job they do.',['const PERSONALITIES = '+JSON.stringify(PERSONALITIES,null,2),chooseJob]],
  ['How a job is carried out: who is sent, which tile it needs, and stepping off the tile afterwards.',[startJob,jobTile,doJob,stepOff,closestCrew,aimWanted,aimError,nearestPickup,nearestHole,walkTo,route,rand]],
  ['Choosing a target: the nearest ship, the weakest, the richest, the one doing best, or the one they blame.',[targetOf]],
  ['Memory: a ship remembers who it thinks hit it. The blame fades slowly.',[noteHit]],
  ['Planning a shot: they imagine firing each of the twelve directions, bounces and all, and pick the one they like. Some aim ahead of a moving ship, some love a shot off the wall, some refuse an angle that would come back at them.',[planAim,traceShot,canShoot]],
  ['Mood: numbers drift toward a late-match self, and a grudge can make them stop being sensible. The difficulty level is applied here too.',[stateOfMind,'const DIFFICULTY = '+JSON.stringify(DIFFICULTY,null,2)]],
  ['Seeing a shot coming and stepping out of its line.',[threat,dodgeDir]],
  ['Leaving one crew member holding a move tile on purpose, fetching them back when it stops helping, and noticing one left on a button by mistake.',[parkStillGood,moveToward,strayCrew]],
  ['Knowing where the wells are, hiding behind a big asteroid, and where home is.',[gatherGoal,coverSpot]],
  ['One tick of the whole game, 60 times a second, and how it ends.',[stepGame]],
  ['The ship as it is drawn in the code, and the numbers that set the feel.',['const SHIP_ROWS = '+JSON.stringify(SHIP_ROWS,null,2),'const TUNE = '+JSON.stringify(TUNE,null,2)]]
];
RULES.forEach(([say,fns])=>{
  const d=document.createElement('details'), s=document.createElement('summary'), w=document.createElement('div'), p=document.createElement('pre');
  s.textContent=say;w.className='code';p.textContent=fns.map(String).join('\n\n');
  w.appendChild(p);d.appendChild(s);d.appendChild(w);$('rules').appendChild(d);
});

function readColors(){
  const cs=getComputedStyle(document.documentElement);
  for(const k of ['bg','space','wall','floor','air','gun','rock','energy','accent','you','foe','foe2','foe3','foe4','foe5','foe6','foe7','foe8','bad','ball','glyph','line'])col[k]=cs.getPropertyValue('--'+k).trim();
}
function resize(){   // the field is the whole stage; the controls and status sit on top of it
  dpr=window.devicePixelRatio||1;
  if(full){stage.style.height='';}
  else{
    const w=stage.parentElement.clientWidth;
    stage.style.height=Math.round(Math.max(340,Math.min(window.innerHeight-12,w*1.7,900)))+'px';
  }
  W=stage.clientWidth;H=stage.clientHeight;
  const z=ZOOMS[zoom];
  cell=z.fit?Math.max(2,Math.min(W,H*0.9)/(2*game.arena.reach+3))                       // the whole arena on screen
            :Math.max(4,Math.round(Math.max(10,Math.min(26,Math.floor(Math.min(W,H)/19)))*z.k));
  $('zoomOut').disabled=zoom===0;$('zoomIn').disabled=zoom===ZOOMS.length-1;
  cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
}
function glyph(cmd,x,y){
  const g=ctx,c=cell,cx=x+c/2,cy=y+c/2,r=c*0.26;
  g.fillStyle=col.glyph;g.globalAlpha=0.75;
  if(DIR[cmd]){
    const [dx,dy]=DIR[cmd];
    g.beginPath();g.moveTo(cx+dx*r,cy+dy*r);g.lineTo(cx-dx*r+dy*r,cy-dy*r+dx*r);g.lineTo(cx-dx*r-dy*r,cy-dy*r-dx*r);g.closePath();g.fill();
  }else if(cmd==='F'){g.beginPath();g.arc(cx,cy,r*0.8,0,7);g.fill();}
  else if(cmd==='O'){g.font='600 '+Math.round(c*0.5)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('O2',cx,cy+0.5);}
  else{
    const cw=cmd==='e',a0=cw?Math.PI*0.9:Math.PI*0.1,a1=cw?Math.PI*2.1:-Math.PI*1.1;
    g.strokeStyle=col.glyph;g.lineWidth=Math.max(1.5,c*0.09);
    g.beginPath();g.arc(cx,cy,r,a0,a1,!cw);g.stroke();
    const ex=cx+Math.cos(a1)*r,ey=cy+Math.sin(a1)*r,t=a1+(cw?1:-1)*Math.PI/2,h=c*0.16;
    g.beginPath();g.moveTo(ex+Math.cos(t)*h,ey+Math.sin(t)*h);g.lineTo(ex+Math.cos(a1)*h,ey+Math.sin(a1)*h);g.lineTo(ex-Math.cos(a1)*h,ey-Math.sin(a1)*h);g.closePath();g.fill();
    g.lineWidth=1;
  }
  g.globalAlpha=1;
}
function caseName(ship){   // who The Prosecutor blames most right now
  let top=0.9,who=null;for(const id in ship.bot.suspect)if(ship.bot.suspect[id]>top){top=ship.bot.suspect[id];who=+id;}
  if(who===null)return 'NO CASE YET';
  return 'v. '+(who===0?'YOU':PERSONALITIES[game.ships[who].bot.personality].name.replace('The ','').toUpperCase());
}
// How each owner's name is painted on its deck. rows: the two lines of text. fx: what each letter does (i = which letter, t = match time, row = 0 or 1).
const DECK={
  you:       {font:'700 #px "Space Grotesk",sans-serif', color:'#ffffff', rows:()=>['YOU','']},
  drifter:   {font:'300 #px "Inter",sans-serif', color:'#cfe3f5', rows:()=>['drifter',''], fx:(i,t)=>({dx:Math.sin(t*0.5)*1.1,dy:Math.sin(t*0.9+i)*0.1,alpha:0.8})},
  hunter:    {font:'italic 700 #px "Space Grotesk",sans-serif', color:'#ff7b66', rows:()=>['HUNTER','›››››'],
              fx:(i,t,n,row)=>row?{alpha:(Math.floor(t*6)%n)===i?1:0.25}:{dx:Math.sin(t*23+i*5)>0.9?0.07:0}},
  hoarder:   {font:'900 #px "Playfair Display",serif', color:'#ffd35c', rows:s=>['HOARDER','●'.repeat(s.energy)], fx:(i,t,n,row)=>row?{dy:-Math.abs(Math.sin(t*2+i*0.5))*0.1}:{}},
  sniper:    {font:'400 #px "JetBrains Mono",monospace', color:'#e6ecf2', gap:0.5, size:0.6, rows:()=>['SNIPER',''], extra:'laser'},
  ledger:    {font:'600 #px "JetBrains Mono",monospace', color:'#b9f5c8', size:0.66, rows:s=>['THE LEDGER','BAL '+String(s.energy).padStart(2,'0')+'.00'],
              fx:(i,t,n,row,s)=>row&&s.energy<3?{color:'#ff8a8a'}:{}, extra:'ruled'},
  prosecutor:{font:'900 #px "Playfair Display",serif', color:'#ffffff', rows:s=>['PROSECUTOR',caseName(s)], fx:(i,t,n,row)=>row?{color:'#ff6a5c'}:{}, tilt:[0,-0.07], stamp:true, size:0.7},
  sunshine:  {font:'700 #px "Fredoka",sans-serif', color:'#ffe27a', size:0.95, rows:()=>['SUN','SHINE'], extra:'rays',
              fx:(i,t,n,row)=>({dy:Math.sin(t*3+i*0.8+row*2)*0.13,color:'hsl('+Math.round((t*50+i*40+row*120)%360)+',95%,72%)'})},
  weekend:   {font:'400 #px "Permanent Marker",cursive', color:'#ffe27a', size:0.85, rows:()=>['WEEKEND','WARRIOR'],
              fx:(i,t,n,row)=>({rot:Math.sin(i*12.9898+row*78.233)*0.22+(row&&i===n-1?0.9+Math.sin(t*2)*0.15:0),dy:Math.sin(i*4.1+row)*0.1+(row&&i===n-1?0.12:0),dx:row?0.3:-0.2})},
  dusty:     {font:'400 #px "Special Elite",monospace', color:'#d9c9a8', rows:()=>['DUSTY',''], fx:i=>({alpha:0.35+0.55*Math.abs(Math.sin(i*2.7+1))}), extra:'dust'}
};
try{for(const k in DECK)document.fonts.load(DECK[k].font.replace('#','20'));for(const k in FONTS)document.fonts.load(FONTS[k].f.replace('#','20'));}catch(e){}   // ask for the lettering before the first frame needs it
function deckWord(g,str,cx,cy,c,st,t,row,ship){   // one line of deck paint, letter by letter
  if(!str)return;
  const chars=[...str];
  let fs=c*(st.size||0.78);
  const setF=()=>{g.font=st.font.replace('#',fs.toFixed(1));}, measure=()=>chars.map(ch=>g.measureText(ch).width+(st.gap||0)*fs), sum=a=>a.reduce((x,y)=>x+y,0);
  setF();let ws=measure(),w=sum(ws);
  const lim=(st.frame?5.8:6.5)*c;
  if(w>lim){fs*=lim/w;setF();ws=measure();w=sum(ws);}          // shrink to fit the seven floor tiles
  g.save();g.translate(cx,cy);if(st.tilt)g.rotate(st.tilt[row]);
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  if(st.stamp&&row){g.strokeStyle='#ff6a5c';g.lineWidth=Math.max(1.5,fs*0.12);g.strokeRect(-w/2-fs*0.3,-fs*0.66,w+fs*0.6,fs*1.3);}
  if(st.frame){                                              // a frame around the line, in the name's own colour
    const bx=-w/2-fs*0.3,by=-fs*0.66,bw=w+fs*0.6,bh=fs*1.3;g.lineWidth=Math.max(1.5,fs*0.1);g.strokeStyle=st.color;g.globalAlpha=0.9;
    if(st.frame==='plate'){g.fillStyle='rgba(0,0,0,.6)';g.fillRect(bx,by,bw,bh);g.strokeRect(bx,by,bw,bh);}
    if(st.frame==='box')g.strokeRect(bx,by,bw,bh);
    if(st.frame==='under'){g.beginPath();g.moveTo(-w/2,fs*0.62);g.lineTo(w/2,fs*0.62);g.stroke();}
    if(st.frame==='brackets')for(const sg of [-1,1]){const ex=sg*(w/2+fs*0.3);g.beginPath();g.moveTo(ex-sg*fs*0.28,by);g.lineTo(ex,by);g.lineTo(ex,by+bh);g.lineTo(ex-sg*fs*0.28,by+bh);g.stroke();}
    g.globalAlpha=1;
  }
  let x=-w/2;
  chars.forEach((ch,i)=>{
    const a=st.fx?st.fx(i,t,chars.length,row,ship):{};
    g.save();g.translate(x+ws[i]/2+(a.dx||0)*fs,(a.dy||0)*fs);if(a.rot)g.rotate(a.rot);
    g.globalAlpha=a.alpha==null?0.95:a.alpha;
    g.lineWidth=Math.max(2,fs*0.24);g.strokeStyle='rgba(0,0,0,.7)';g.strokeText(ch,0,0);
    g.fillStyle=a.color||st.color;g.fillText(ch,0,0);
    g.restore();x+=ws[i];
  });
  g.restore();g.globalAlpha=1;g.lineWidth=1;
}
function deckPaint(g,ship,si,X,Y,c,t){   // the owner's name on the two plain rows of floor, plus that owner's own touch
  const o=otherLook(game,si), st=si===me?myStyle():o?myStyle(o):(DECK[ship.bot.personality]||DECK.you), rows=si===me?myRows(ship):o?myRows(ship,o):st.rows(ship), cx=X(ship.x+SW/2);   // a person's ship uses the name and parts they chose
  const has=k=>st.extra===k||(st.extras&&st.extras.includes(k));
  if(has('orbit')){
    const ox=X(ship.x+SW/2),oy=Y(ship.y+4.5);g.fillStyle=st.color;
    for(let i=0;i<3;i++){const a=t*1.4+i*Math.PI*2/3;g.globalAlpha=0.9;g.beginPath();g.arc(ox+Math.cos(a)*c*3.1,oy+Math.sin(a)*c*3.1,Math.max(2,c*0.16),0,7);g.fill();}
    g.globalAlpha=1;
  }
  if(has('twinkle')){
    g.strokeStyle=st.color;g.lineWidth=Math.max(1,c*0.07);
    for(let i=0;i<7;i++){const k=Math.floor(t*0.7+i*0.37),ph=(t*0.7+i*0.37)%1,r=c*0.22*Math.sin(ph*Math.PI);
      const tx=X(ship.x+1.4+((Math.sin(k*12.9898+i*78.233)*43758.5453)%1+1)%1*6.2),ty=Y(ship.y+1.4+((Math.sin(k*39.346+i*11.135)*24634.6345)%1+1)%1*6.2);
      g.globalAlpha=0.85;g.beginPath();g.moveTo(tx-r,ty);g.lineTo(tx+r,ty);g.moveTo(tx,ty-r);g.lineTo(tx,ty+r);g.stroke();}
    g.globalAlpha=1;g.lineWidth=1;
  }
  if(has('ruled')){g.strokeStyle=st.color;g.globalAlpha=0.45;for(const ry of [3,7]){g.beginPath();g.moveTo(X(ship.x+1.2),Y(ship.y+ry)-2);g.lineTo(X(ship.x+7.8),Y(ship.y+ry)-2);g.stroke();}g.globalAlpha=1;}
  if(has('rays')){
    const gx=X(ship.x+ship.gun.x+0.5),gy=Y(ship.y+ship.gun.y+0.5);
    g.strokeStyle='#ffd35c';g.lineWidth=Math.max(1.5,c*0.1);g.globalAlpha=0.8;
    for(let i=0;i<12;i++){const a=t*0.6+i*Math.PI/6,r0=c*0.8,r1=c*(1.1+0.12*Math.sin(t*4+i));g.beginPath();g.moveTo(gx+Math.cos(a)*r0,gy+Math.sin(a)*r0);g.lineTo(gx+Math.cos(a)*r1,gy+Math.sin(a)*r1);g.stroke();}
    g.globalAlpha=1;g.lineWidth=1;
  }
  if(has('laser')){
    const gx=X(ship.x+ship.gun.x+0.5),gy=Y(ship.y+ship.gun.y+0.5),d=gunDir(ship.gunK);
    g.strokeStyle='#ff5a4d';g.globalAlpha=0.3;g.setLineDash([c*0.5,c*0.4]);g.lineDashOffset=-t*c*2;
    g.beginPath();g.moveTo(gx,gy);g.lineTo(gx+d[0]*c*40,gy+d[1]*c*40);g.stroke();g.setLineDash([]);g.lineDashOffset=0;g.globalAlpha=1;
  }
  if(has('dust')){
    g.fillStyle='#d9c9a8';g.globalAlpha=0.5;
    for(let i=0;i<9;i++){const dx=1.2+((i*2.37+t*0.12*(1+i%3))%6.6),dy=1.2+((i*1.61+Math.sin(t*0.3+i)*0.4+6.6)%6.6);g.fillRect(X(ship.x+dx),Y(ship.y+dy),Math.max(1.5,c*0.08),Math.max(1.5,c*0.08));}
    g.globalAlpha=1;
  }
  deckWord(g,rows[0],cx,Y(ship.y+2.5),c,st,t,0,ship);
  deckWord(g,rows[1],cx,Y(ship.y+6.5),c,st,t,1,ship);
}
function arenaPath(g,PX,PY,scale){   // trace the arena's outline, for the field or for the small map
  const a=game.arena;
  g.beginPath();
  if(a.bars){                                               // the X's outline: twelve corners
    const u=a.bars[0],L=a.L,W=a.W,pts=[[L,W],[W,W],[W,L],[-W,L],[-W,W],[-L,W],[-L,-W],[-W,-W],[-W,-L],[W,-L],[W,-W],[L,-W]];
    pts.forEach((q,k)=>{const x=PX(ACX+q[0]*u[0]-q[1]*u[1]),y=PY(ACY+q[0]*u[1]+q[1]*u[0]);if(k)g.lineTo(x,y);else g.moveTo(x,y);});
    g.closePath();return;
  }
  if(!a.walls.length){g.arc(PX(ACX),PY(ACY),a.R*scale,0,7);return;}
  a.walls.forEach((w,k)=>{
    const ang=Math.atan2(w[1],w[0])+Math.PI/a.walls.length, x=PX(ACX+Math.cos(ang)*a.reach), y=PY(ACY+Math.sin(ang)*a.reach);
    if(k)g.lineTo(x,y);else g.moveTo(x,y);
  });
  g.closePath();
}
function draw(dt){
  const g=ctx,c=cell;
  if(frame++%30===0)readColors();
  const tc=ZOOMS[zoom].fit?[ACX,ACY]:shipCentre(game.ships[me]), e=c>=7?1:0, mt=game.tick*TICK;   // e: the thin gap between tiles, dropped when zoomed far out
  if(!cam)cam={x:tc[0],y:tc[1]};
  const k=Math.min(1,dt*8);cam.x+=(tc[0]-cam.x)*k;cam.y+=(tc[1]-cam.y)*k;   // the view glides after your ship
  const X=wx=>(wx-cam.x)*c+W/2, Y=wy=>(wy-cam.y)*c+H*(ZOOMS[zoom].fit?0.5:0.44);                    // your ship sits a little above the middle, clear of the controls
  g.setTransform(dpr,0,0,dpr,0,0);
  g.fillStyle='#0c1117';g.fillRect(0,0,W,H);                                  // outside the arena is always dark, so the glass controls read in either theme
  g.fillStyle=col.space;arenaPath(g,X,Y,c);g.fill();
  g.strokeStyle=col.wall;g.lineWidth=3;g.stroke();g.lineWidth=1;
  g.strokeStyle=col.energy;g.globalAlpha=0.4;g.setLineDash([3,5]);
  for(const src of game.sources){g.beginPath();g.arc(X(src.x),Y(src.y),1.3*c,0,7);g.stroke();}
  g.setLineDash([]);g.globalAlpha=1;
  g.fillStyle=col.energy;
  for(const p of game.pickups){const px=X(p.x),py=Y(p.y),h=c*0.4;g.beginPath();g.moveTo(px,py-h);g.lineTo(px+h,py);g.lineTo(px,py+h);g.lineTo(px-h,py);g.closePath();g.fill();}
  for(const rk of game.rocks){
    g.fillStyle=col.rock;g.beginPath();g.arc(X(rk.x),Y(rk.y),ROCK_R[rk.size]*c,0,7);g.fill();
    g.strokeStyle=col.wall;g.stroke();
  }
  game.ships.forEach((ship,si)=>{
    const sc=shipCentre(ship);
    if(Math.abs(X(sc[0])-W/2)>W/2+6*c||Math.abs(Y(sc[1])-H/2)>H/2+6*c)return;     // off the screen
    const out=ship.crew.every(cr=>cr.hp<=0), team=shipTints(game)[si].c;
    ship.cells.forEach((q,i)=>{
      if(!q)return;
      const x=X(ship.x+i%SW),y=Y(ship.y+Math.floor(i/SW));
      if(q.wall&&!q.hole){
        g.fillStyle=q.gun?col.gun:team;g.fillRect(x+e/2,y+e/2,c-e,c-e);                 // the hull wears its owner's colour
        if(!q.gun&&q.hp<TUNE.wallHp&&c>=7){                                              // cracked: a pale slash with a dark edge, so it shows on any colour
          g.beginPath();g.moveTo(x+3,y+c-3);g.lineTo(x+c-3,y+3);
          g.strokeStyle='#000';g.lineWidth=4;g.stroke();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();g.lineWidth=1;
        }
        return;
      }
      g.fillStyle=col.floor;g.fillRect(x+e/2,y+e/2,c-e,c-e);
      if(q.air<TUNE.lowAir&&!q.wall){g.globalAlpha=0.8;g.fillStyle=col.bad;}                                  // dangerously thin: straight to red
      else{g.globalAlpha=0.06+0.86*Math.max(0,Math.min(1,(q.air-TUNE.lowAir)/(100-TUNE.lowAir)));g.fillStyle=col.air;}   // full is deep blue, fading as it thins
      g.fillRect(x+e/2,y+e/2,c-e,c-e);g.globalAlpha=1;
      if(q.wall){g.strokeStyle=col.bad;g.lineWidth=2;g.strokeRect(x+2,y+2,c-4,c-4);g.lineWidth=1;}
      if(q.cmd&&c>=7)glyph(q.cmd,x,y);
    });
    if(c>=9)deckPaint(g,ship,si,X,Y,c,mt);
    const gx=X(ship.x+ship.gun.x+0.5),gy=Y(ship.y+ship.gun.y+0.5),d=gunDir(ship.gunK);
    g.strokeStyle=col.gun;g.lineWidth=Math.max(3,c*0.24);g.lineCap='round';
    g.beginPath();g.moveTo(gx,gy);g.lineTo(gx+d[0]*c*1.3,gy+d[1]*c*1.3);g.stroke();g.lineWidth=1;
    ship.crew.forEach((cr,ci)=>{
      const x=X(ship.x+cr.x+0.5),y=Y(ship.y+cr.y+0.5);
      g.globalAlpha=cr.hp>0?1:0.45;
      g.fillStyle=cr.hp>0?'hsl('+Math.round(cr.hp*1.2)+',75%,38%)':'#666';g.beginPath();g.arc(x,y,c*0.36,0,7);g.fill();   // green at full health, through yellow, to red
      g.strokeStyle=team;g.lineWidth=Math.max(2,c*0.14);g.stroke();g.lineWidth=1;                                        // the rim says whose crew it is
      g.fillStyle='#fff';g.font='600 '+Math.round(c*0.5)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';
      g.fillText(cr.hp>0?String(ci+1):'×',x,y+0.5);
      g.globalAlpha=1;
      if(si===me&&ci===active){g.strokeStyle=col.ball;g.lineWidth=2;g.beginPath();g.arc(x,y,c*0.54,0,7);g.stroke();g.lineWidth=1;}
      if(cr.push>0){g.strokeStyle=col.ball;g.lineWidth=3;g.beginPath();g.arc(x,y,c*0.6,-Math.PI/2,-Math.PI/2+Math.PI*2*cr.push/TUNE.patchTime);g.stroke();g.lineWidth=1;}
    });
    const cx=X(sc[0]), cy=Y(sc[1]);
    if(out){                                                   // a ship with nobody left: greyed over and stamped
      g.globalAlpha=0.62;g.fillStyle=col.space;g.beginPath();g.arc(cx,cy,5.6*c,0,7);g.fill();g.globalAlpha=1;
      g.fillStyle='#fff';g.font='700 '+Math.round(c*1.6)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('OUT',cx,cy);
    }
    if(c>=9)return;                                            // close up, the name is painted on the deck instead
    const name=shipLabel(game,si), fs=Math.max(10,Math.round(c*0.7));   // zoomed far out: a small tag above the ship
    g.font='600 '+fs+'px sans-serif';g.textAlign='center';g.textBaseline='middle';
    const tw=g.measureText(name).width+fs*1.6, tx=cx-tw/2, ty=Y(ship.y)-fs*1.7;
    g.globalAlpha=0.85;g.fillStyle=col.space;g.fillRect(tx,ty,tw,fs*1.5);g.globalAlpha=1;
    g.fillStyle=team;g.fillRect(tx,ty,fs*0.5,fs*1.5);
    g.fillStyle=out?'#9aa7b5':'#fff';g.fillText(name,cx+fs*0.25,ty+fs*0.78);
    if(out){g.strokeStyle='#9aa7b5';g.lineWidth=1.5;g.beginPath();g.moveTo(tx+fs*0.8,ty+fs*0.78);g.lineTo(tx+tw-fs*0.3,ty+fs*0.78);g.stroke();g.lineWidth=1;}
  });
  g.fillStyle=col.ball;
  for(const b of game.balls){g.beginPath();g.arc(X(b.x),Y(b.y),Math.max(2.5,c*0.18),0,7);g.fill();}
  // the small map of the whole arena, top right
  const mr=Math.max(28,Math.min(58,c*2.4)), mx=W-mr-8, my=mr+8, ms=mr/game.arena.reach;
  const MX=wx=>mx+(wx-ACX)*ms, MY=wy=>my+(wy-ACY)*ms;
  g.globalAlpha=0.8;g.fillStyle=col.space;arenaPath(g,MX,MY,ms);g.fill();g.globalAlpha=1;
  g.strokeStyle=col.wall;g.lineWidth=1.5;g.stroke();g.lineWidth=1;
  g.strokeStyle=col.energy;for(const src of game.sources){g.beginPath();g.arc(MX(src.x),MY(src.y),2.5,0,7);g.stroke();}
  g.fillStyle=col.energy;for(const p of game.pickups)g.fillRect(MX(p.x)-1,MY(p.y)-1,2,2);
  g.fillStyle=col.rock;for(const rk of game.rocks){g.beginPath();g.arc(MX(rk.x),MY(rk.y),Math.max(1.2,ROCK_R[rk.size]*ms),0,7);g.fill();}
  game.ships.forEach((sh,si)=>{                              // on the map a ship that is out is a hollow ring
    const q=shipCentre(sh), r=Math.max(3,4.5*ms);g.beginPath();g.arc(MX(q[0]),MY(q[1]),r,0,7);
    const tint=shipTints(game)[si].c;
    if(sh.crew.every(cr=>cr.hp<=0)){g.strokeStyle=tint;g.lineWidth=1.5;g.stroke();g.lineWidth=1;}
    else{g.fillStyle=tint;g.fill();}
  });
  g.fillStyle=col.ball;for(const b of game.balls){g.beginPath();g.arc(MX(b.x),MY(b.y),1.5,0,7);g.fill();}
  // your energy: beside the map when there is room, under it when there is not
  const en=game.ships[me].energy, n=TUNE.energyMax, pw=Math.max(4,Math.floor(c*0.3)), ph=Math.max(9,Math.floor(c*0.7)), bw=n*(pw+2)-2, fs=Math.max(10,Math.round(c*0.65));
  const beside=W>=460, bx=beside?mx-mr-10-bw-16:W-bw-24, by=beside?8:my+mr+8;
  g.globalAlpha=0.8;g.fillStyle=col.space;g.fillRect(bx,by,bw+16,fs+ph+18);g.globalAlpha=1;
  g.fillStyle=en>0?'#fff':col.bad;g.font='600 '+fs+'px sans-serif';g.textAlign='left';g.textBaseline='top';
  g.fillText('Energy '+en+' / '+n,bx+8,by+6);
  for(let i=0;i<n;i++){const px=bx+8+i*(pw+2),py=by+fs+11;if(i<en){g.fillStyle=col.energy;g.fillRect(px,py,pw,ph);}else{g.strokeStyle=col.wall;g.strokeRect(px+0.5,py+0.5,pw-1,ph-1);}}
}
function hud(){   // one short row per ship, top left: name, the two crew, air, energy
  const h=$('hud'), order=game.ships.map((q,i)=>i).filter(i=>i!==me).concat(me);
  if(!h.children.length){
    order.forEach(si=>{
      const lab=document.createElement('b');
      lab.textContent=shipLabel(game,si).replace('The ','');
      lab.style.borderLeft='4px solid '+shipTints(game)[si].css;lab.id='nm'+si;
      h.appendChild(lab);
      for(let i=0;i<3;i++){const b=document.createElement('div');b.className='bar'+(i===2?' airbar':'');b.id='hb'+si+i;b.appendChild(document.createElement('i'));b.setAttribute('role','img');h.appendChild(b);}
      const a=document.createElement('span');a.className='num';a.id='en'+si;h.appendChild(a);
    });
  }
  order.forEach(si=>{
    const s=game.ships[si];
    s.crew.forEach((cr,i)=>{const b=$('hb'+si+i);b.firstChild.style.width=cr.hp+'%';b.classList.toggle('low',cr.hp<40);b.setAttribute('aria-label','Crew '+(i+1)+' health '+Math.round(cr.hp));});
    const air=avgAir(s), ab=$('hb'+si+2);ab.firstChild.style.width=air+'%';ab.setAttribute('aria-label','Air '+Math.round(air));
    const gone=s.crew.every(cr=>cr.hp<=0);
    $('nm'+si).classList.toggle('out',gone);
    $('en'+si).textContent=gone?'OUT':'E'+s.energy;
  });
}
