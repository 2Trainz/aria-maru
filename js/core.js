//CORE-START
const ACX=0.5, ACY=0.5, SW=9, SH=9, SHIP_R=5.2, TICK=1/60, RATE=0.2, LEAK=0.1;
const SHIP_ROWS=[
"  #####  ",
" #..U..# ",
"#.......#",
"#..q.e..#",
"#L..G..R#",
"#.O.F...#",
"#.......#",
" #..D..# ",
"  #####  "];
const TUNE={airEvery:6, crewStep:0.14, botStep:0.32, patchTime:1.2, moveCd:0.25, turnCd:0.4, fireCd:2.0,
            ballSpeed:6, maxBounces:4, lowAir:40, hurtPerSec:4, rocks:5,
            wallHp:2, energyStart:10, energyMax:15, sourceFirst:3, sourceEvery:4, sourceHome:360, sourceCap:20, driftSpeed:0.6, driftReach:14, oxyCd:1.0, oxyAdd:10};
const ROCK_R=[0,0.6,1.1,1.7,2.6];
const DIR={U:[0,-1],R:[1,0],D:[0,1],L:[-1,0]};
const SHAPES={circle:{name:'Circle',sides:0,turn:0}, square:{name:'Square',sides:4,turn:0},
              hexagon:{name:'Hexagon',sides:6,turn:0}, triangle:{name:'Triangle',sides:3,turn:Math.PI/2},
              cross:{name:'X',sides:0,turn:0,cross:true}};
const SIZES={small:{name:'Small',R:30}, medium:{name:'Medium',R:48}, large:{name:'Large',R:70}, huge:{name:'Huge',R:100}, giant:{name:'Giant',R:150}};

function makeArena(shape,size){   // a circle, or a shape with flat walls. R is the distance from the middle to the edge (to the middle of a wall).
  const sh=SHAPES[shape]?shape:'circle', sz=SIZES[size]?size:'medium', S=SHAPES[sh], R=SIZES[sz].R, walls=[];
  for(let k=0;k<S.sides;k++){const a=S.turn+k*2*Math.PI/S.sides;walls.push([Math.cos(a),Math.sin(a)]);}   // each wall is stored as the direction it faces
  if(S.cross){                                            // an X is two long bars laid across each other on the diagonals
    const q=Math.SQRT1_2, L=R*1.35, W=R*0.42;             // L = half a bar's length, W = half its width
    return {shape:sh,size:sz,R,walls,bars:[[q,q],[-q,q]],L,W,reach:Math.hypot(L,W)};
  }
  return {shape:sh,size:sz,R,walls,reach:S.sides?R/Math.cos(Math.PI/S.sides):R};                          // reach = distance to the farthest corner
}
function edgesHit(arena,x,y,r){   // which edges something of radius r is poking through, and by how much
  const out=[], dx=x-ACX, dy=y-ACY;
  if(arena.bars){                                         // inside the X means inside either bar; if in neither, the bar it is least outside of turns it back
    let best=out, least=Infinity;
    for(const u of arena.bars){
      const al=dx*u[0]+dy*u[1], ac=dy*u[0]-dx*u[1], h=[];           // how far along the bar, and how far across it
      if(Math.abs(al)>arena.L-r)h.push([Math.sign(al)*u[0],Math.sign(al)*u[1],Math.abs(al)-(arena.L-r)]);
      if(Math.abs(ac)>arena.W-r)h.push([-Math.sign(ac)*u[1],Math.sign(ac)*u[0],Math.abs(ac)-(arena.W-r)]);
      if(!h.length)return out;
      const m=Math.max(...h.map(e=>e[2]));if(m<least){least=m;best=h;}
    }
    return best;
  }
  if(!arena.walls.length){
    const d=Math.hypot(dx,dy);
    if(d>arena.R-r)out.push([dx/d,dy/d,d-(arena.R-r)]);
    return out;
  }
  for(const w of arena.walls){const d=dx*w[0]+dy*w[1];if(d>arena.R-r)out.push([w[0],w[1],d-(arena.R-r)]);}
  return out;
}
function fitsArena(arena,x,y,r){return edgesHit(arena,x,y,r).length===0;}
function bounceInArena(game,o,r){   // turn something back at the edge, whatever the arena's shape; says whether it bounced
  const hits=edgesHit(game.arena,o.x,o.y,r);
  for(const h of hits){
    const dot=o.vx*h[0]+o.vy*h[1];
    if(dot>0){o.vx-=2*dot*h[0];o.vy-=2*dot*h[1];}
    o.x-=h[0]*h[2];o.y-=h[1]*h[2];
  }
  return hits.length>0;
}

function rand(game){   // a repeatable dice roll: the same seed always gives the same rolls
  let t=game.seed=(game.seed+0x6D2B79F5)|0;
  t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
  return ((t^(t>>>14))>>>0)/4294967296;
}
function makeShip(id,x,y,gunK){
  const cells=[], floors=[];
  let gun=null;
  SHIP_ROWS.forEach((row,ry)=>[...row].forEach((ch,rx)=>{
    if(ch===' ')cells.push(null);                                  // not part of the ship
    else if(ch==='#'||ch==='G'){cells.push({wall:true,hole:false,hp:TUNE.wallHp,gun:ch==='G',air:0,cmd:null});if(ch==='G')gun={x:rx,y:ry};}
    else{cells.push({wall:false,hole:false,gun:false,air:100,cmd:ch==='.'?null:ch});floors.push({x:rx,y:ry});}
  }));
  const crew=[{x:2,y:2},{x:6,y:2}].map(p=>({x:p.x,y:p.y,hp:100,wait:0,push:0,pushDir:null}));
  return {id,x,y,cells,floors,gun,gunK,energy:TUNE.energyStart,cd:{move:0,turn:0,fire:0,oxy:0},crew,drift:[0,0],px:x,py:y,home:[x+SW/2,y+SH/2],
    stats:{shots:0,landed:0,holes:0,downed:0,rocks:0,own:0,found:0,fixes:0,air:0,outAt:null},   // what this ship did, for the end of the match
    bot:{personality:'drifter',active:0,pause:0,thinkT:0,job:null,plan:null,mind:null,suspect:{},parked:null,reply:null}};
}
function shipCentre(ship){return [ship.x+SW/2,ship.y+SH/2];}
function makeGame(seed,opts){
  opts=opts||{};
  const ps=(opts.personalities||['drifter','sniper']).slice(), arena=makeArena(opts.shape,opts.size);
  const game={seed:seed|0,seed0:seed|0,opts:{shape:arena.shape,size:arena.size,personalities:ps,difficulty:DIFFICULTY[opts.difficulty]?opts.difficulty:'lockin'},arena,
              tick:0,over:null,balls:[],rocks:[],pickups:[],sources:[],ships:[]};
  const humans=Math.max(1,Math.min(9,opts.humans|0));               // people flying: you, and in a shared match the others at the table
  if(humans>1)game.opts.humans=humans;
  const n=ps.length+humans;                                         // one ship per person, plus one per personality listed
  const ring=Math.min(arena.R-SHIP_R-1,Math.max(arena.R*0.5,7/Math.sin(Math.PI/n)));   // far enough out that neighbours cannot overlap
  for(let i=0;i<n;i++){
    let a=Math.PI/2+i*2*Math.PI/n, cx=ACX+Math.cos(a)*ring, cy=ACY+Math.sin(a)*ring;   // evenly round a ring, you at the bottom
    if(arena.bars){                                       // in an X: one ship at the end of each arm, then the next four further in
      a=Math.PI/4+(i%4)*Math.PI/2;const d=Math.max(0,arena.L-SHIP_R-1.5-Math.floor(i/4)*Math.max(13.5,arena.L/3));
      cx=ACX+Math.cos(a)*d;cy=ACY+Math.sin(a)*d;
    }
    const k=((Math.round(Math.atan2(ACX-cx,-(ACY-cy))/(Math.PI/6))%12)+12)%12;            // guns start pointing at the middle
    const ship=makeShip(i,Math.round(cx-SW/2),Math.round(cy-SH/2),k);
    if(i>=humans)ship.bot.personality=ps[i-humans];
    game.ships.push(ship);
  }
  const rocks=Math.max(2,Math.round(TUNE.rocks*arena.R/48));
  for(let i=0;i<rocks;i++){                             // a handful of big slow ones, in a loose ring around the middle
    const a=(i+rand(game)*0.6)/rocks*Math.PI*2, d=Math.min(5+rand(game)*2,arena.R*0.2);
    const va=rand(game)*Math.PI*2, sp=0.3+rand(game)*0.5;
    game.rocks.push({x:ACX+Math.cos(a)*d,y:ACY+Math.sin(a)*d,vx:Math.cos(va)*sp,vy:Math.sin(va)*sp,size:4});
  }
  for(const r of game.rocks)for(const sh of game.ships){     // an asteroid that would start on top of a ship starts on the far side of the middle instead
    const c=shipCentre(sh);if(Math.hypot(r.x-c[0],r.y-c[1])<SHIP_R+ROCK_R[r.size]+0.5){r.x=2*ACX-r.x;r.y=2*ACY-r.y;}
  }
  placeSources(game,Math.ceil(n/2));                    // energy wells: half as many as there are ships, rounded up
  return game;
}
function placeSources(game,count){   // spread the energy wells about: random spots, kept apart from each other and from where ships start
  const A=game.arena;
  for(let i=0;i<count;i++){
    let best=null;
    for(let tries=0;tries<30;tries++){                  // try a number of random spots and keep the roomiest one
      const a=rand(game)*Math.PI*2, d=Math.sqrt(rand(game))*A.reach, x=ACX+Math.cos(a)*d, y=ACY+Math.sin(a)*d;
      if(!fitsArena(A,x,y,6))continue;
      let room=Infinity;
      for(const o of game.sources)room=Math.min(room,Math.hypot(x-o.x,y-o.y));
      for(const sh of game.ships){const c=shipCentre(sh);room=Math.min(room,Math.hypot(x-c[0],y-c[1])*1.5);}
      if(!best||room>best.room)best={room,x,y};
      if(tries>=7&&best)break;                          // only "somewhat" spread: stop after a few good tries
    }
    game.sources.push({x:best?best.x:ACX,y:best?best.y:ACY,next:rand(game)*TUNE.sourceFirst});   // wells start empty
  }
}
function spawnPickup(game,i){   // one unit of energy leaves well number i, heading off at a random angle
  const src=game.sources[i], a=rand(game)*Math.PI*2;
  game.pickups.push({x:src.x,y:src.y,dx:Math.cos(a),dy:Math.sin(a),vx:0,vy:0,src:i});
}
function feedSources(game){   // every well gives one unit every few seconds, all match long, while it creeps towards the middle of the arena
  const wait=TUNE.sourceEvery;                                     // seconds between units from one well
  game.sources.forEach((src,i)=>{
    if(src.home==null)src.home=Math.hypot(src.x-ACX,src.y-ACY)/TUNE.sourceHome;   // its speed: set once, so every well reaches the middle at the same moment
    const d=Math.hypot(src.x-ACX,src.y-ACY), step=src.home*TICK;
    if(d<=step){src.x=ACX;src.y=ACY;}else{src.x-=(src.x-ACX)/d*step;src.y-=(src.y-ACY)/d*step;}
    src.next-=TICK;
    if(src.next>0)return;
    src.next=wait;
    if(game.pickups.filter(q=>q.src===i).length<TUNE.sourceCap)spawnPickup(game,i);
  });
}
function stepPickups(game){   // each unit drifts very slowly, and slower still the further it gets from its well
  for(const q of game.pickups){
    const src=game.sources[q.src], far=Math.hypot(q.x-src.x,q.y-src.y);
    const speed=TUNE.driftSpeed*Math.max(0,1-far/TUNE.driftReach);
    q.vx=q.dx*speed;q.vy=q.dy*speed;
    q.x+=q.vx*TICK;q.y+=q.vy*TICK;
    if(bounceInArena(game,q,0.5)){const m=Math.hypot(q.vx,q.vy)||1;q.dx=q.vx/m;q.dy=q.vy/m;}   // it turns back at the arena's edge
  }
}
function collectPickups(game){   // a ship that touches one takes it, unless it is already full
  for(const ship of game.ships){
    const c=shipCentre(ship);
    game.pickups=game.pickups.filter(p=>{
      if(ship.energy>=TUNE.energyMax||Math.hypot(p.x-c[0],p.y-c[1])>SHIP_R)return true;
      ship.energy++;ship.stats.found++;return false;
    });
  }
}
function restoreAir(ship){   // every floor tile gains a tenth of a full tile, up to full
  ship.stats.air++;
  for(const c of ship.cells)if(c&&!c.wall)c.air=Math.min(100,c.air+TUNE.oxyAdd);
}
function cellAt(ship,x,y){return (x<0||y<0||x>=SW||y>=SH)?null:ship.cells[y*SW+x];}
function isOpen(c){return !c.wall||c.hole;}

function stepAir(ship){
  const next=ship.cells.map(c=>c?c.air:0);
  ship.cells.forEach((c,i)=>{
    if(!c||!isOpen(c))return;
    const x=i%SW, y=(i-x)/SW;
    for(const d in DIR){
      const n=cellAt(ship,x+DIR[d][0],y+DIR[d][1]);
      if(!n) next[i]+=LEAK*(0-c.air);                 // outside the ship is space: always 0, and air leaks to it slowly
      else if(isOpen(n)) next[i]+=RATE*(n.air-c.air); // a fifth of the difference
    }
  });
  ship.cells.forEach((c,i)=>{if(c)c.air=next[i];});
}

function crewHealth(ship){
  for(const cr of ship.crew){
    if(cr.hp<=0)continue;
    if(cellAt(ship,cr.x,cr.y).air<TUNE.lowAir) cr.hp=Math.max(0,cr.hp-TUNE.hurtPerSec*TICK);
  }
}

function moveCrew(ship,cr,dir,stepTime){
  if(cr.hp<=0)return;
  cr.wait-=TICK;
  if(!dir){cr.push=0;return;}
  const tx=cr.x+DIR[dir][0], ty=cr.y+DIR[dir][1], c=cellAt(ship,tx,ty);
  if(c&&c.wall&&!c.gun&&(c.hole||c.hp<TUNE.wallHp)){patchPush(ship,cr,c,dir);return;}   // damaged or holed: push to fix
  const other=ship.crew.find(o=>o!==cr&&o.x===tx&&o.y===ty);
  if(other&&other.hp<=0){bodyPush(ship,cr,other,dir);return;}                           // a body in the way: lean on it to slide it along
  cr.push=0;
  if(cr.wait>0||!c||c.wall)return;
  if(other)return;
  cr.x=tx;cr.y=ty;cr.wait=stepTime;
}

function bodyPush(ship,cr,body,dir){   // lean on a body for as long as a wall fix takes and it slides one tile; it costs no energy
  const bx=body.x+DIR[dir][0], by=body.y+DIR[dir][1], b=cellAt(ship,bx,by);
  if(!b||b.wall){cr.push=0;return;}        // nowhere for it to go
  if(cr.pushDir!==dir){cr.pushDir=dir;cr.push=0;}
  cr.push+=TICK;
  if(cr.push>=TUNE.patchTime){body.x=bx;body.y=by;cr.push=0;}   // it presses whatever tile it lands on
}
function patchPush(ship,cr,hole,dir){
  if(ship.energy<1){cr.push=0;return;}      // no energy, no fix
  if(cr.pushDir!==dir){cr.pushDir=dir;cr.push=0;}
  cr.push+=TICK;
  if(cr.push>=TUNE.patchTime){
    ship.energy--;ship.stats.fixes++;        // one energy per fix, whether the wall was cracked or gone
    cellAt(ship,cr.x,cr.y).air+=hole.air;   // the air in the hole is pushed back inside
    hole.air=0;hole.hole=false;hole.hp=TUNE.wallHp;cr.push=0;
  }
}

function runTiles(game,ship){
  for(const k in ship.cd)ship.cd[k]-=TICK;
  let dx=0, dy=0, turn=0, fire=false, oxy=false;
  for(const cr of ship.crew){                 // a body presses its tile just as well as a living crew member
    const cmd=cellAt(ship,cr.x,cr.y).cmd;
    if(!cmd)continue;
    if(DIR[cmd]){dx+=DIR[cmd][0];dy+=DIR[cmd][1];}   // presses add up, so opposite ones cancel
    else if(cmd==='F')fire=true;
    else if(cmd==='O')oxy=true;
    else turn+=cmd==='e'?1:-1;
  }
  if((dx||dy)&&ship.cd.move<=0){
    if(dx)moveShip(game,ship,[Math.sign(dx),0]);     // two different directions at once move the ship diagonally
    if(dy)moveShip(game,ship,[0,Math.sign(dy)]);
    ship.cd.move=TUNE.moveCd;
  }
  if(turn&&ship.cd.turn<=0){ship.gunK=(ship.gunK+(turn>0?1:11))%12;ship.cd.turn=TUNE.turnCd;}
  if(fire&&ship.cd.fire<=0&&ship.energy>=1){ship.energy--;fireGun(game,ship);ship.cd.fire=TUNE.fireCd;}      // one energy per shot
  if(oxy&&ship.cd.oxy<=0&&ship.energy>=1&&ship.cells.some(c=>c&&!c.wall&&c.air<100)){ship.energy--;restoreAir(ship);ship.cd.oxy=TUNE.oxyCd;}   // one energy per press
}

function moveShip(game,ship,d){
  const nx=ship.x+d[0], ny=ship.y+d[1];
  if(!fitsArena(game.arena,nx+SW/2,ny+SH/2,SHIP_R))return;                                  // stay inside the arena
  if(game.ships.some(o=>o!==ship&&Math.abs(nx-o.x)<SW&&Math.abs(ny-o.y)<SH))return;        // no overlapping the other ship
  ship.x=nx;ship.y=ny;
}

function gunDir(k){const a=k*Math.PI/6;return [Math.sin(a),-Math.cos(a)];}   // k counts 30° steps, 0 = straight up

function fireGun(game,ship){
  const d=gunDir(ship.gunK);
  ship.bot.reply=null;                                    // any shot settles a one-shot debt
  ship.stats.shots++;
  game.balls.push({x:ship.x+ship.gun.x+0.5,y:ship.y+ship.gun.y+0.5,
    vx:d[0]*TUNE.ballSpeed,vy:d[1]*TUNE.ballSpeed,owner:ship.id,safe:true,bounces:0});
}

function stepBall(game,b){
  const st=(game.ships[b.owner]||{}).stats||{};          // the shooter's tally
  b.x+=b.vx*TICK;b.y+=b.vy*TICK;
  if(bounceInArena(game,b,0))b.bounces++;
  if(b.bounces>TUNE.maxBounces)return false;
  for(const k of game.rocks){
    if(Math.hypot(b.x-k.x,b.y-k.y)<ROCK_R[k.size]){st.rocks++;splitRock(game,k,b);return false;}   // a shot is used up on an asteroid
  }
  let insideOwner=false;
  for(const ship of game.ships){
    const c=cellAt(ship,Math.floor(b.x-ship.x),Math.floor(b.y-ship.y));
    if(!c)continue;
    if(ship.id===b.owner&&b.safe){insideOwner=true;continue;}   // a fresh shot passes out of its own ship
    if(c.wall&&!c.hole){
      if(!c.gun){if(ship.id===b.owner)st.own++;else st.landed++;if(--c.hp<=0){c.hole=true;if(ship.id!==b.owner)st.holes++;}}
      noteHit(game,ship,b);return false;
    }   // each shot takes one health off a wall; at none it is a hole
    const lx=Math.floor(b.x-ship.x), ly=Math.floor(b.y-ship.y);
    const hit=ship.crew.find(cr=>cr.hp>0&&cr.x===lx&&cr.y===ly);
    if(hit){hit.hp=0;if(ship.id===b.owner)st.own++;else{st.landed++;st.downed++;}noteHit(game,ship,b);return false;}                              // a shot that reaches a crew member kills them
  }
  if(b.safe&&!insideOwner)b.safe=false;
  return true;
}

function stepRock(game,k){
  const r=ROCK_R[k.size];
  k.x+=k.vx*TICK;k.y+=k.vy*TICK;
  bounceInArena(game,k,r);
  for(const ship of game.ships){                       // bounce off a ship as if it were a ball
    const c=shipCentre(ship), dx=k.x-c[0], dy=k.y-c[1], d=Math.hypot(dx,dy)||1, reach=SHIP_R-0.3+r;
    if(d>=reach)continue;
    const nx=dx/d, ny=dy/d, dot=k.vx*nx+k.vy*ny;
    if(dot<0){k.vx-=2*dot*nx;k.vy-=2*dot*ny;}
    k.x=c[0]+nx*reach;k.y=c[1]+ny*reach;
  }
  bounceInArena(game,k,r);                                  // a ship must never push one out of the arena
}

function splitRock(game,rock,ball){
  game.rocks=game.rocks.filter(k=>k!==rock);
  if(rock.size<=1)return;                               // the smallest just breaks up
  const base=Math.atan2(ball.vy,ball.vx), sp=Math.min(5,Math.hypot(rock.vx,rock.vy)*1.2+0.8);
  for(const side of [-1,1]){
    const a=base+side*(0.5+rand(game)*0.6), r=ROCK_R[rock.size-1];
    const piece={x:rock.x+Math.cos(a)*r,y:rock.y+Math.sin(a)*r,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,size:rock.size-1};
    bounceInArena(game,piece,r);
    game.rocks.push(piece);
  }
}

function walkTo(ship,cr,tx,ty){   // which way to step next; a person walks around buttons they do not mean to press
  if(cr.x===tx&&cr.y===ty)return null;
  return route(ship,cr,tx,ty,true)||route(ship,cr,tx,ty,false);
}
function route(ship,cr,tx,ty,aroundTiles){   // the first step of the shortest way there, going around the gun, walls and the other crew member
  const from=new Array(SW*SH).fill(null), start=cr.y*SW+cr.x, queue=[start];
  from[start]='start';
  while(queue.length){
    const i=queue.shift(), x=i%SW, y=(i-x)/SW;
    if(x===tx&&y===ty){
      let j=i, d=null;
      while(from[j]!=='start'){d=from[j];j-=DIR[d][0]+DIR[d][1]*SW;}   // walk the trail back to the first step
      return d;
    }
    for(const d in DIR){
      const nx=x+DIR[d][0], ny=y+DIR[d][1], c=cellAt(ship,nx,ny), n=ny*SW+nx;
      if(!c||c.wall||from[n])continue;
      if(ship.crew.some(o=>o!==cr&&o.x===nx&&o.y===ny))continue;
      if(aroundTiles&&c.cmd&&!(nx===tx&&ny===ty))continue;
      from[n]=d;queue.push(n);
    }
  }
  return null;                                                     // no way through right now
}
function nearestHole(ship,cr,cracksToo){   // the closest floor tile that touches a hole (or a crack, if asked), and which way to push from it
  let best=null;
  ship.cells.forEach((c,i)=>{
    if(!c||!c.wall||c.gun||!(c.hole||(cracksToo&&c.hp<TUNE.wallHp)))return;
    const x=i%SW, y=Math.floor(i/SW);
    for(const d in DIR){
      const fx=x-DIR[d][0], fy=y-DIR[d][1], f=cellAt(ship,fx,fy);
      if(!f||f.wall)continue;
      if(ship.crew.some(o=>o!==cr&&o.x===fx&&o.y===fy))continue;   // a crewmate is already there
      const dist=Math.abs(fx-cr.x)+Math.abs(fy-cr.y);
      if(!best||dist<best.dist)best={dist,fx,fy,d};
    }
  });
  return best;
}
const DIFFICULTY={   // how sharp the other ships are. pace stretches or shrinks every pause they take; step is how long their crew take per tile (yours take 0.14)
  free:      {name:'Free',       pace:1.7,  step:0.45, calm:0.55},   // calm: how much of their urge to aim and shoot is left
  lockin:    {name:'Lock in',    pace:1,    step:0.32},
  terminator:{name:'Terminator', pace:0.35, step:0.14, sharp:true}   // sharp: everyone aims ahead, refuses shots that come back, and steps out of the way
};
const PERSONALITIES={
  // "want" says how much each kind of job pulls at this player. The job with the strongest pull is the one they do.
  // tolerance: how many degrees off target they will still shoot. keepAway: how close another ship may come before they back off.
  // prefers: which ship they go after: the nearest, the weakest (fewest crew, thinnest air) or the richest (most energy).
  drifter:{name:'Drifter', think:0.8, swapTime:0.35, restMin:0.3, restMax:1.8, breatheBelow:60, reserve:0, tolerance:16, keepAway:0, prefers:'nearest',
           want:{fix:100, breathe:60, flee:0,  mend:0,  gather:0,  aim:0,  lineup:0,  shoot:0,  wander:10}},
  hunter: {name:'Hunter',  think:0.5, swapTime:0.3,  restMin:0.2, restMax:0.6, breatheBelow:50, reserve:3, tolerance:16, keepAway:0, prefers:'weakest', bluffs:true,
           want:{fix:100, breathe:60, flee:0,  mend:8,  gather:25, aim:40, lineup:0,  shoot:35, wander:5}},
  hoarder:{name:'Hoarder', think:0.6, swapTime:0.4,  restMin:0.3, restMax:1.0, breatheBelow:75, reserve:8, tolerance:16, keepAway:0, prefers:'richest', parks:true, knowsWells:true,
           want:{fix:100, breathe:80, flee:0,  mend:30, gather:50, aim:10, lineup:0,  shoot:8,  wander:5}},
  sniper: {name:'Sniper',  think:0.7, swapTime:0.4,  restMin:0.4, restMax:1.0, breatheBelow:55, reserve:1, tolerance:3,  keepAway:24, prefers:'nearest',
           want:{fix:100, breathe:70, flee:55, dodge:40, mend:20, gather:12, aim:45, lineup:40, shoot:60, wander:3}},

  // Four Stazione panelists, from dogfighter/PANELISTS.md. Extra traits:
  //   leads: aims where a moving ship will be.  careful: will not take an angle that comes back at itself.
  //   banks: likes a shot that arrives off the wall.  likesRocks: happy to shoot asteroids.  tidy:false: leaves crew standing on tiles.
  //   blames: who it holds responsible for a hit.  grudge: how many hits from one ship before it stops being sensible.
  //   late: what its numbers drift toward over the first four minutes.
  //   parks: leaves one crew member holding a move tile on purpose and works with the other.  knowsWells: heads for a well when no energy is near, and is keener on gathering than the others.
  //   want.dodge: steps out of the line of a shot it sees coming.  bluffs: points its gun at one ship while meaning another.  replies: fires one shot back at whoever hit it.
  //   straightOnly: never counts on a bounce.  hides: tucks in behind a big asteroid.  home: drifts back to where it started.
  ledger: {name:'The Ledger', think:0.9, swapTime:0.3, restMin:0.4, restMax:0.8, breatheBelow:70, reserve:6, tolerance:4, keepAway:28, prefers:'weakest',
           leads:true, careful:true, parks:true, knowsWells:true, late:{reserve:1, want:{gather:25, shoot:75}},
           want:{fix:100, breathe:75, flee:45, dodge:70, mend:45, gather:55, aim:40, lineup:50, shoot:55, wander:0}},
  prosecutor:{name:'The Prosecutor', think:0.4, swapTime:0.25, restMin:0.15, restMax:0.5, breatheBelow:45, reserve:2, tolerance:22, keepAway:0, prefers:'suspect',
           blames:'nearest-on-bounce', grudge:2,
           want:{fix:100, breathe:50, flee:0,  mend:60, gather:20, aim:55, lineup:10, shoot:50, wander:5}},
  sunshine:{name:'Sunshine', think:0.6, swapTime:0.3, restMin:0.2, restMax:0.9, breatheBelow:35, reserve:0, tolerance:20, keepAway:0, prefers:'leader',
           banks:true,
           want:{fix:90,  breathe:55, flee:0,  mend:10, gather:35, aim:45, lineup:5,  shoot:55, wander:10}},
  weekend:{name:'Weekend Warrior', think:1.0, swapTime:0.6, restMin:0.6, restMax:2.4, breatheBelow:30, reserve:0, tolerance:32, keepAway:0, prefers:'nearest',
           likesRocks:true, tidy:false, replies:true, late:{tolerance:14, think:0.7},
           want:{fix:85,  breathe:70, flee:5,  mend:0,  gather:30, aim:25, lineup:0,  shoot:40, wander:45}},
  dusty:  {name:'Dusty', think:0.8, swapTime:0.35, restMin:0.3, restMax:1.0, breatheBelow:65, reserve:2, tolerance:6, keepAway:0, prefers:'nearest',
           straightOnly:true, hides:true, home:true,
           want:{fix:100, breathe:70, flee:0,  mend:70, hide:60, home:30, gather:15, aim:40, lineup:30, shoot:50, wander:3}}
};
function avgAir(ship){let t=0,n=0;for(const c of ship.cells)if(c&&!c.wall){t+=c.air;n++;}return t/n;}
function findTile(ship,cmd){return ship.floors.find(f=>cellAt(ship,f.x,f.y).cmd===cmd);}
function targetOf(game,ship,how){   // which other ship this player has in mind; only ships with someone alive count
  const a=shipCentre(ship);let best=null;
  if(!how&&ship.bot.reply!=null){                             // it owes somebody one shot back
    const o=game.ships[ship.bot.reply];
    if(o&&o!==ship&&o.crew.some(c=>c.hp>0)){const b=shipCentre(o);return {score:0,d:Math.hypot(b[0]-a[0],b[1]-a[1]),dx:b[0]-a[0],dy:b[1]-a[1],ship:o};}
    ship.bot.reply=null;
  }
  how=how||PERSONALITIES[ship.bot.personality].prefers;
  for(const o of game.ships){
    const up=o.crew.filter(c=>c.hp>0).length;
    if(o===ship||!up)continue;
    const b=shipCentre(o), d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const holes=o.cells.filter(c=>c&&c.wall&&c.hole).length, blame=ship.bot.suspect[o.id]||0;
    const score=how==='weakest'?up*100+avgAir(o)-holes*15+d*0.2     // fewest crew, thinnest air, most holes; distance breaks ties
               :how==='richest'?-o.energy*10+d*0.2
               :how==='leader'?-(up*100+avgAir(o)+o.energy*5)+d*0.2 // whoever is doing best
               :how==='suspect'&&blame>0.2?-1000*blame              // whoever it blames most; with nobody to blame, the nearest
               :d;
    if(!best||score<best.score)best={score,d,dx:b[0]-a[0],dy:b[1]-a[1],ship:o};
  }
  return best;
}
function noteHit(game,ship,ball){   // a ship remembers who it thinks just hit it
  const p=PERSONALITIES[ship.bot.personality];
  let who=ball.owner;
  if(p.blames==='nearest-on-bounce'&&ball.bounces>0){const n=targetOf(game,ship,'nearest');if(n)who=n.ship.id;}   // a bounced shot gets pinned on whoever is closest
  if(who!==ship.id){ship.bot.suspect[who]=(ship.bot.suspect[who]||0)+1;if(p.replies)ship.bot.reply=who;}
}
function traceShot(game,ship,k,target,lead,shift){   // imagine firing in direction k: what would the shot do?
  const c=shipCentre(ship), sx=c[0]+(shift?shift[0]:0), sy=c[1]+(shift?shift[1]:0), d=gunDir(k), dt=0.1;
  const o={x:sx,y:sy,vx:d[0]*TUNE.ballSpeed,vy:d[1]*TUNE.ballSpeed};
  let bounces=0, left=false, miss=Infinity;
  for(let t=dt;t<45;t+=dt){
    o.x+=o.vx*dt;o.y+=o.vy*dt;
    if(bounceInArena(game,o,0)&&++bounces>TUNE.maxBounces)break;
    const own=Math.hypot(o.x-sx,o.y-sy);
    if(!left){if(own>SHIP_R)left=true;}
    else if(own<SHIP_R-0.7)return {hits:'self',bounces,t,miss};
    for(const r of game.rocks)if(Math.hypot(o.x-r.x-r.vx*t,o.y-r.y-r.vy*t)<ROCK_R[r.size]+0.3)return {hits:'rock',bounces,t,miss};   // asteroids keep drifting while the shot flies
    for(const s of game.ships){
      if(s===ship)continue;
      const q=shipCentre(s), far=Math.hypot(o.x-q[0]-(lead?s.drift[0]*t:0),o.y-q[1]-(lead?s.drift[1]*t:0));   // leading: where that ship will be by then
      if(target&&s===target)miss=Math.min(miss,far);
      if(far<SHIP_R-0.7)return {hits:target&&s===target?'target':'other',bounces,t,miss};
    }
  }
  return {hits:null,bounces,t:45,miss};
}
function planAim(game,ship,p){   // look at all twelve gun directions and pick the one this player likes best
  const tgt=targetOf(game,ship);
  if(!tgt)return {k:ship.gunK,good:false,move:null};
  const bearing=Math.atan2(tgt.dx,-tgt.dy)/(Math.PI/6);
  let best=null;
  for(let k=0;k<12;k++){
    const r=traceShot(game,ship,k,tgt.ship,p.leads);
    const off=Math.abs(((k-bearing)%12+18)%12-6);            // how many 30° steps away from pointing straight at them
    let score=-off*2;
    const hit=r.hits==='target'&&!(p.straightOnly&&r.bounces>0);              // some will not count on a bounce at all
    if(hit)score+=100-r.t+(p.banks?r.bounces*40:-r.bounces*10);                // a hit is what counts; some players love one off the wall
    else if(r.hits==='rock')score+=p.likesRocks?30:-3;
    else if(r.hits==='self')score-=p.careful?200:30;
    const good=hit||(p.likesRocks&&r.hits==='rock');
    if(!best||score>best.score)best={score,k,good};
  }
  let move=null;                                             // and whether nudging the ship one tile would turn the current line into a hit
  if(!best.good){
    let now=traceShot(game,ship,best.k,tgt.ship,p.leads).miss;
    for(const d in DIR){
      const r=traceShot(game,ship,best.k,tgt.ship,p.leads,DIR[d]);
      const m=r.hits==='target'?-1:r.miss;
      if(m<now-0.05){now=m;move=d;}
    }
  }
  if(p.bluffs&&(ship.energy<=p.reserve||ship.cd.fire>1)){   // not about to fire: point the gun at somebody else for now
    const a=shipCentre(ship);let decoy=null;
    for(const o of game.ships){
      if(o===ship||o===tgt.ship||o.crew.every(c=>c.hp<=0))continue;
      const q=shipCentre(o), far=Math.hypot(q[0]-a[0],q[1]-a[1]);
      if(!decoy||far<decoy.far)decoy={far,k:((Math.round(Math.atan2(q[0]-a[0],-(q[1]-a[1]))/(Math.PI/6))%12)+12)%12};
    }
    if(decoy)return {k:decoy.k,good:false,move:null,bluff:true};
  }
  return {k:best.k,good:best.good,move};
}
function moveToward(game,ship,dx,dy,skip){   // which move tile takes the ship toward a point that far away; skip = a tile already being held down
  const c=shipCentre(ship), want=[];
  const hx=Math.abs(dx)>0.6?(dx>0?'R':'L'):null, hy=Math.abs(dy)>0.6?(dy>0?'D':'U'):null;
  if(Math.abs(dx)>=Math.abs(dy)){if(hx)want.push(hx);if(hy)want.push(hy);}else{if(hy)want.push(hy);if(hx)want.push(hx);}
  for(const d of want){
    if(d===skip)continue;
    if(fitsArena(game.arena,c[0]+DIR[d][0],c[1]+DIR[d][1],SHIP_R))return d;
  }
  return null;
}
function threat(game,ship){   // a shot whose path runs through this ship in the next few seconds, if there is one
  const c=shipCentre(ship);let best=null;
  for(const b of game.balls){
    if(b.owner===ship.id&&b.safe)continue;
    const rx=c[0]-b.x, ry=c[1]-b.y, t=(rx*b.vx+ry*b.vy)/(b.vx*b.vx+b.vy*b.vy);
    if(t<0||t>4)continue;
    const ox=rx-b.vx*t, oy=ry-b.vy*t;                    // from the shot's line to the ship's middle, at its closest
    if(Math.hypot(ox,oy)>SHIP_R+0.6)continue;
    if(!best||t<best.t)best={t,ox,oy,vx:b.vx,vy:b.vy};
  }
  return best;
}
function dodgeDir(game,ship,th){   // step sideways out of the line, toward whichever side the ship already leans
  let ox=th.ox, oy=th.oy;
  if(Math.hypot(ox,oy)<0.3){ox=-th.vy;oy=th.vx;}
  const c=shipCentre(ship);let best=null;
  for(const d in DIR){
    if(!fitsArena(game.arena,c[0]+DIR[d][0],c[1]+DIR[d][1],SHIP_R))continue;
    const pull=DIR[d][0]*ox+DIR[d][1]*oy;
    if(!best||pull>best.pull)best={pull,d};
  }
  return best?best.d:null;
}
function coverSpot(game,ship){   // a place behind the nearest big asteroid, on the far side from the nearest ship
  const near=targetOf(game,ship,'nearest');
  if(!near)return null;
  const c=shipCentre(ship), f=shipCentre(near.ship);let best=null;
  for(const r of game.rocks){
    if(r.size<3)continue;
    const d=Math.hypot(r.x-c[0],r.y-c[1]);
    if(d>30||(best&&d>=best.d))continue;
    const ax=r.x-f[0], ay=r.y-f[1], m=Math.hypot(ax,ay)||1, off=ROCK_R[r.size]+SHIP_R+1;
    best={d,x:r.x+ax/m*off,y:r.y+ay/m*off};
  }
  return best;
}
function gatherGoal(game,ship,p){   // where the energy is: the nearest unit, or for those who know the wells, the nearest well
  const c=shipCentre(ship);let best=nearestPickup(game,ship);
  if((p.knowsWells||ship.energy<=1)&&(!best||best.d>25)){   // anyone who is nearly out goes looking for a well too
    best=null;
    for(const w of game.sources){const d=Math.hypot(w.x-c[0],w.y-c[1]);if(!best||d<best.d)best={d,dx:w.x-c[0],dy:w.y-c[1]};}
    if(best&&best.d<3)return null;                       // already sitting on the well, waiting
  }
  return best;
}
function parkStillGood(game,ship,p){   // is the crew member left on a move tile still pushing the ship the right way?
  const pk=ship.bot.parked;let dx=0, dy=0;
  if(pk.kind==='gather'){const g=ship.energy<TUNE.energyMax&&gatherGoal(game,ship,p);if(!g)return false;dx=g.dx;dy=g.dy;}
  else{const t=targetOf(game,ship,'nearest');if(!t||t.d>=p.keepAway+3)return false;dx=-t.dx;dy=-t.dy;}
  const v=DIR[pk.cmd], c=shipCentre(ship);
  if(v[0]*dx+v[1]*dy<=0.6)return false;
  return fitsArena(game.arena,c[0]+v[0],c[1]+v[1],SHIP_R);   // no use pushing against the arena wall
}
function canShoot(game,ship,p){   // careful shooters wait for a line that will land; loose ones fire when it is roughly right
  const plan=ship.bot.plan;
  if(plan&&plan.good&&ship.gunK===plan.k)return true;
  if(p.tolerance<10||ship.energy<=p.reserve||aimError(game,ship)>p.tolerance)return false;   // a rough shot only above this ship's own reserve
  const t=targetOf(game,ship), r=traceShot(game,ship,ship.gunK,t&&t.ship,p.leads);            // and only if they can see it will not be thrown away
  if(r.hits==='self'||(r.hits==='rock'&&!p.likesRocks))return false;
  return r.hits==='target'||r.miss<SHIP_R+p.tolerance*0.15;                                   // a near miss is close enough for a loose shooter
}
function stateOfMind(game,ship,p){   // the personality as it is right now: drifting toward its late-match self, and bent by any grudge
  const f=Math.min(1,game.tick/60/240), q=Object.assign({},p,{want:Object.assign({},p.want)});
  if(p.late)for(const k in p.late){
    if(k==='want'){for(const w in p.late.want)q.want[w]=p.want[w]+(p.late.want[w]-p.want[w])*f;}
    else q[k]=p[k]+(p.late[k]-p[k])*f;
  }
  if(p.grudge){
    let top=0;for(const id in ship.bot.suspect)top=Math.max(top,ship.bot.suspect[id]);
    if(top>=p.grudge){q.reserve=0;q.want.breathe*=0.5;q.want.aim*=1.4;q.want.shoot*=1.4;}   // a case is open: it forgets to breathe
  }
  const d=DIFFICULTY[game.opts.difficulty]||DIFFICULTY.lockin;      // the difficulty level sits on top of the character
  q.think*=d.pace;q.swapTime*=d.pace;q.restMin*=d.pace;q.restMax*=d.pace;
  if(d.calm){q.want.aim*=d.calm;q.want.lineup*=d.calm;q.want.shoot*=d.calm;}
  if(d.sharp){q.leads=true;q.careful=true;q.want.dodge=Math.max(q.want.dodge||0,70);}
  return q;
}
function aimWanted(game,ship){   // the gun direction this player has settled on
  return ship.bot.plan?ship.bot.plan.k:ship.gunK;
}
function aimError(game,ship,shift){   // how many degrees the gun is off the target (optionally: if the ship moved one tile)
  const t=targetOf(game,ship);
  if(!t)return 0;
  const sx=shift?shift[0]:0, sy=shift?shift[1]:0;
  const off=Math.atan2(t.dx-sx,-(t.dy-sy))*180/Math.PI-ship.gunK*30;
  return Math.abs(((off+540)%360)-180);
}
function nearestPickup(game,ship){
  const c=shipCentre(ship);let best=null;
  for(const p of game.pickups){const d=Math.hypot(p.x-c[0],p.y-c[1]);if(!best||d<best.d)best={d,dx:p.x-c[0],dy:p.y-c[1]};}
  return best;
}
function closestCrew(ship,alive,x,y){   // a player sends whoever is nearer
  let best=alive[0];
  for(const i of alive){const c=ship.crew[i],b=ship.crew[best];if(Math.abs(c.x-x)+Math.abs(c.y-y)<Math.abs(b.x-x)+Math.abs(b.y-y))best=i;}
  return best;
}
function strayCrew(ship,alive){   // someone left standing on a button by a job that got dropped half-way
  const bot=ship.bot;
  return alive.find(i=>cellAt(ship,ship.crew[i].x,ship.crew[i].y).cmd
    &&!(bot.parked&&bot.parked.crew===i)&&!(bot.job&&!bot.job.done&&bot.job.crew===i));
}
function chooseJob(game,ship,p,alive){   // weigh every job this player could do right now and name the strongest
  const pull={wander:p.want.wander};
  const canPay=ship.energy>=1, air=avgAir(ship);
  if(canPay&&alive.some(i=>nearestHole(ship,ship.crew[i])))pull.fix=p.want.fix;
  else if(ship.energy>p.reserve+2&&alive.some(i=>nearestHole(ship,ship.crew[i],true)))pull.mend=p.want.mend;   // cracks, when there is energy to spare
  if(canPay&&air<p.breatheBelow)pull.breathe=p.want.breathe*(0.4+(p.breatheBelow-air)/p.breatheBelow);
  if(ship.energy<TUNE.energyMax&&gatherGoal(game,ship,p)){
    pull.gather=p.want.gather*(1-ship.energy/TUNE.energyMax)*(p.knowsWells?1.25:1);
  }
  const tgt=targetOf(game,ship), near=targetOf(game,ship,'nearest'), plan=ship.bot.plan;
  if(near&&near.d<p.keepAway)pull.flee=p.want.flee;
  if(p.want.dodge&&threat(game,ship))pull.dodge=p.want.dodge;       // a shot is coming straight at us
  const c0=shipCentre(ship), cover=p.hides?coverSpot(game,ship):null;
  if(cover){if(Math.hypot(cover.x-c0[0],cover.y-c0[1])>2)pull.hide=p.want.hide;}
  else if(p.home&&Math.hypot(ship.home[0]-c0[0],ship.home[1]-c0[1])>6)pull.home=p.want.home;
  const pk=ship.bot.parked;
  if(p.tidy!==false&&strayCrew(ship,alive)!==undefined)pull.tidy=97;   // a tidy player notices and walks them off
  if(pk&&!parkStillGood(game,ship,p))pull.unpark=95;                // fetch the crew member we left holding a tile
  if(pk&&pull[pk.kind]!==undefined&&!jobTile(game,ship,pk.kind,p))delete pull[pk.kind];   // that job is already being done by the parked one
  if(tgt&&plan&&ship.energy>p.reserve){                 // how much each ship holds back is its own reserve; some hold back nothing
    if(canShoot(game,ship,p))pull.shoot=p.want.shoot;
    else if(ship.gunK!==plan.k)pull.aim=p.want.aim;                 // turn the gun to the chosen direction
    else if(plan.move&&!cover)pull.lineup=p.want.lineup;                    // or shift the ship until the line is true
  }
  let kind='wander';
  for(const k in pull)if(pull[k]>pull[kind])kind=k;
  return kind;
}
function startJob(game,ship,kind,p,alive){   // decide which crew member does it
  const pk=ship.bot.parked;
  if(pk&&kind!=='unpark'&&kind!=='tidy'){const free=alive.filter(i=>i!==pk.crew);if(free.length)alive=free;}   // the parked one stays put
  const job={kind,crew:alive[0],leaving:false,done:false,t:0,goal:null};
  if(kind==='unpark'){job.crew=pk.crew;job.leaving=true;return job;}
  if(kind==='tidy'){job.crew=strayCrew(ship,alive);job.leaving=true;return job;}
  if(kind==='fix'||kind==='mend'){
    let best=null;
    for(const i of alive){const h=nearestHole(ship,ship.crew[i],kind==='mend');if(h&&(!best||h.dist<best.dist))best={dist:h.dist,i};}
    if(best)job.crew=best.i;
  }else if(kind==='wander'){
    job.crew=alive[Math.floor(rand(game)*alive.length)];
    const spots=p.tidy===false?ship.floors:ship.floors.filter(f=>!cellAt(ship,f.x,f.y).cmd);   // tidy players do not idle on a button
    job.goal=spots[Math.floor(rand(game)*spots.length)];
  }else{
    const t=jobTile(game,ship,kind,p);
    if(t)job.crew=closestCrew(ship,alive,t.x,t.y);
  }
  return job;
}
function jobTile(game,ship,kind,p){   // the tile this job needs someone standing on, right now
  p=p||ship.bot.mind||PERSONALITIES[ship.bot.personality];
  const skip=ship.bot.parked?ship.bot.parked.cmd:null;            // a move tile somebody is already holding
  if(kind==='breathe')return findTile(ship,'O');
  if(kind==='shoot')return findTile(ship,'F');
  if(kind==='aim'){const diff=(aimWanted(game,ship)-ship.gunK+12)%12;return diff===0?null:findTile(ship,diff<=6?'e':'q');}
  if(kind==='gather'){const g=gatherGoal(game,ship,p);const d=g&&moveToward(game,ship,g.dx,g.dy,skip);return d?findTile(ship,d):null;}
  if(kind==='lineup')return ship.bot.plan&&ship.bot.plan.move?findTile(ship,ship.bot.plan.move):null;
  if(kind==='flee'){const t=targetOf(game,ship,'nearest');const d=t&&moveToward(game,ship,-t.dx,-t.dy,skip);return d?findTile(ship,d):null;}
  if(kind==='dodge'){const th=threat(game,ship);const d=th&&dodgeDir(game,ship,th);return d?findTile(ship,d):null;}
  if(kind==='hide'||kind==='home'){
    const c=shipCentre(ship), spot=kind==='hide'?coverSpot(game,ship):{x:ship.home[0],y:ship.home[1]};
    if(!spot||Math.hypot(spot.x-c[0],spot.y-c[1])<1.5)return null;
    const d=moveToward(game,ship,spot.x-c[0],spot.y-c[1],skip);
    return d?findTile(ship,d):null;
  }
  return null;
}
function stepOff(ship,cr){   // the nearest plain floor tile, so nobody is left pressing something by accident
  let best=null;
  for(const f of ship.floors){
    if(cellAt(ship,f.x,f.y).cmd||ship.crew.some(o=>o!==cr&&o.x===f.x&&o.y===f.y))continue;
    const d=Math.abs(f.x-cr.x)+Math.abs(f.y-cr.y);
    if(!best||d<best.d)best={d,x:f.x,y:f.y};
  }
  return best;
}
function doJob(game,ship,job,p){   // one step of the current job: which way the chosen crew member walks, if any
  const cr=ship.crew[job.crew];
  job.t+=TICK;
  if(job.kind==='fix'||job.kind==='mend'){
    const h=nearestHole(ship,cr,job.kind==='mend');
    if(!h||ship.energy<1){job.done=true;return null;}
    return (cr.x===h.fx&&cr.y===h.fy)?h.d:walkTo(ship,cr,h.fx,h.fy);
  }
  if(job.kind==='unpark'||job.kind==='tidy'){                // walk someone off the tile they are standing on
    const off=cellAt(ship,cr.x,cr.y).cmd?stepOff(ship,cr):null;
    if(!off){if(job.kind==='unpark')ship.bot.parked=null;job.done=true;return null;}
    return walkTo(ship,cr,off.x,off.y);
  }
  if(job.kind==='wander'){
    if((cr.x===job.goal.x&&cr.y===job.goal.y)||job.t>4){job.done=true;ship.bot.pause=p.restMin+rand(game)*(p.restMax-p.restMin);return null;}
    return p.tidy===false?route(ship,cr,job.goal.x,job.goal.y,false):walkTo(ship,cr,job.goal.x,job.goal.y);   // the untidy walk straight over buttons
  }
  if(!job.leaving){
    const over=job.kind==='breathe'?(avgAir(ship)>=90||ship.energy<1)
              :job.kind==='shoot'?(ship.energy<=p.reserve||!canShoot(game,ship,p)||job.t>6)
              :job.kind==='lineup'?(canShoot(game,ship,p)||ship.gunK!==aimWanted(game,ship)||job.t>5)
              :job.kind==='flee'?(!targetOf(game,ship,'nearest')||targetOf(game,ship,'nearest').d>=p.keepAway+3||job.t>5)
              :job.kind==='gather'?(ship.energy>=TUNE.energyMax||!gatherGoal(game,ship,p)||job.t>8)
              :job.kind==='dodge'?(!threat(game,ship)||job.t>4)
              :job.kind==='hide'||job.kind==='home'?job.t>8
              :false;
    const t=over?null:jobTile(game,ship,job.kind,p);
    if(t){
      const step=walkTo(ship,cr,t.x,t.y);                    // null once they are standing on it
      const twoUp=ship.crew.filter(c=>c.hp>0).length>1;
      if(step===null&&cr.x===t.x&&cr.y===t.y&&p.parks&&twoUp&&!ship.bot.parked&&(job.kind==='gather'||job.kind==='flee')){
        ship.bot.parked={crew:job.crew,kind:job.kind,cmd:cellAt(ship,t.x,t.y).cmd};   // leave this one holding the tile and get on with something else
        job.done=true;
      }
      return step;
    }
    job.leaving=true;
  }
  if(p.tidy===false){job.done=true;return null;}            // the untidy leave their crew standing wherever the job ended
  if(!cellAt(ship,cr.x,cr.y).cmd){job.done=true;return null;}
  const off=stepOff(ship,cr);
  if(!off){job.done=true;return null;}
  return walkTo(ship,cr,off.x,off.y);
}
function botDrive(game,ship){   // one player with one pair of hands: one crew member moves at a time, and swapping takes a moment
  const bot=ship.bot, base=PERSONALITIES[bot.personality], out=ship.crew.map(()=>null);
  let p=bot.mind||base;
  const alive=ship.crew.map((c,i)=>i).filter(i=>ship.crew[i].hp>0);
  if(!alive.length)return out;
  if(bot.parked&&ship.crew[bot.parked.crew].hp<=0)bot.parked=null;   // a body cannot be fetched back
  if(bot.pause>0){bot.pause-=TICK;return out;}                       // busy swapping, or taking a breath
  bot.thinkT-=TICK;
  const lost=bot.job&&!alive.includes(bot.job.crew);
  if(!bot.job||bot.job.done||lost||bot.thinkT<=0){                   // they only rethink every so often, like a person
    p=bot.mind=stateOfMind(game,ship,base);                         // how they feel right now
    bot.plan=planAim(game,ship,p);                                  // and where they would point the gun
    bot.thinkT=p.think;
    const kind=chooseJob(game,ship,p,alive);
    if(!bot.job||bot.job.done||lost||(kind!==bot.job.kind&&!bot.job.leaving)){
      bot.job=startJob(game,ship,kind,p,alive);
      if(bot.job.crew!==bot.active){bot.active=bot.job.crew;bot.pause=p.swapTime;return out;}
    }
  }
  out[bot.job.crew]=doJob(game,ship,bot.job,p);
  return out;
}

function stepGame(game,inputs){
  if(game.over)return;
  game.tick++;
  const level=DIFFICULTY[game.opts.difficulty]||DIFFICULTY.lockin, H=game.opts.humans||1;
  game.ships.forEach((ship,si)=>{
    const mine=si<H?(H>1?inputs[si]||[null,null]:inputs):null;   // ship 0 is yours; in a shared match the first few ships each have a person, and inputs holds one pair per person
    const drive=mine||botDrive(game,ship);                  // the rest think for themselves
    ship.crew.forEach((cr,i)=>moveCrew(ship,cr,drive[i],mine?TUNE.crewStep:level.step));
  });
  for(const s of game.ships){
    runTiles(game,s);
    if(game.tick%TUNE.airEvery===0)stepAir(s);
    crewHealth(s);
  }
  for(const k of game.rocks)stepRock(game,k);
  collectPickups(game);
  feedSources(game);stepPickups(game);
  game.balls=game.balls.filter(b=>stepBall(game,b));
  for(const s of game.ships){                               // how fast each ship has been moving lately, and old blame slowly fading
    s.drift=[s.drift[0]*0.97+(s.x-s.px)*60*0.03,s.drift[1]*0.97+(s.y-s.py)*60*0.03];s.px=s.x;s.py=s.y;
    for(const id in s.bot.suspect)s.bot.suspect[id]*=0.9999;
  }
  const down=s=>s.crew.every(c=>c.hp<=0);
  for(const s of game.ships)if(s.stats.outAt===null&&down(s))s.stats.outAt=game.tick;   // when each ship went out
  const others=game.ships.slice(1).every(down);            // last ship with someone alive wins
  if(H===1){if(down(game.ships[0])||others)game.over=down(game.ships[0])&&others?'draw':others?'won':'lost';return;}
  const up=game.ships.filter(s=>!down(s)).length;          // a shared match runs until one ship is left, or until no person is still flying
  if(up<=1||game.ships.slice(0,H).every(down))game.over=resultFor(game,0);
}
function resultFor(game,si){   // how the match ended for one ship: the last one with someone alive wins
  const down=s=>s.crew.every(c=>c.hp<=0);
  return !down(game.ships[si])?'won':game.ships.every(down)?'draw':'lost';
}
//CORE-END
