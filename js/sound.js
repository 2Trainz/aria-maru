// Sound effects made by code: short tones and bursts of noise, no sound files.
// It only listens. Each frame it compares the match with the frame before and plays what changed, so the rules know nothing about sound.
let audio=null, sndSet={vol:60,buzz:true};
try{const s=JSON.parse(localStorage.getItem('dogfighter.sound'));if(s&&typeof s.vol==='number')sndSet={vol:Math.max(0,Math.min(100,s.vol)),buzz:s.buzz!==false};}catch(e){}
function audioOn(){   // browsers only allow sound after a tap or a key press
  try{
    if(!audio){const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;audio=new A();}
    if(audio.state==='suspended')audio.resume();
  }catch(e){audio=null;}
  return audio;
}
addEventListener('pointerdown',audioOn,true);addEventListener('keydown',audioOn,true);

function tone(freq,dur,type,vol,slideTo,delay){   // one note; slideTo bends the pitch over its length
  if(!audio||sndSet.vol<=0)return;
  const t=audio.currentTime+(delay||0), o=audio.createOscillator(), g=audio.createGain();
  o.type=type||'sine';o.frequency.setValueAtTime(freq,t);
  if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
  const v=(vol||0.2)*sndSet.vol/100;
  g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(v,t+0.008);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+dur+0.02);
}
function hiss(dur,vol,cutoff,kind,delay){   // a burst of noise through a filter: low for thuds, high for air
  if(!audio||sndSet.vol<=0)return;
  const t=audio.currentTime+(delay||0), n=Math.floor(audio.sampleRate*dur), buf=audio.createBuffer(1,n,audio.sampleRate), d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=Math.random()*2-1;
  const src=audio.createBufferSource(), f=audio.createBiquadFilter(), g=audio.createGain();
  src.buffer=buf;f.type=kind||'lowpass';f.frequency.value=cutoff||800;
  const v=(vol||0.2)*sndSet.vol/100;
  g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(f);f.connect(g);g.connect(audio.destination);src.start(t);
}
const SFX={   // every effect, by name
  shot:  ()=>{hiss(0.12,0.3,1800);tone(240,0.14,'square',0.12,70);},
  far:   v=>{hiss(0.1,0.1*v,900);},
  hit:   ()=>{hiss(0.3,0.45,500);tone(90,0.3,'sine',0.35,40);},
  landed:()=>{tone(660,0.07,'triangle',0.18);tone(990,0.1,'triangle',0.18,null,0.07);},
  fix:   ()=>{tone(300,0.05,'square',0.12);tone(420,0.07,'square',0.12,null,0.07);},
  air:   ()=>{hiss(0.45,0.2,3000,'highpass');},
  pickup:()=>{tone(880,0.09,'sine',0.16,1320);},
  down:  ()=>{tone(320,0.6,'sawtooth',0.2,55);},
  alarm: ()=>{tone(520,0.09,'square',0.1);tone(520,0.09,'square',0.1,null,0.16);},
  swap:  ()=>{tone(500,0.04,'sine',0.08);},
  win:   ()=>{[523,659,784,1047].forEach((f,i)=>tone(f,0.22,'triangle',0.22,null,i*0.13));},
  lose:  ()=>{[392,311,262,196].forEach((f,i)=>tone(f,0.3,'sawtooth',0.14,null,i*0.18));},
  draw:  ()=>{tone(330,0.3,'triangle',0.16);tone(330,0.4,'triangle',0.16,null,0.32);}
};
function sfx(name,arg){if(audioOn()&&SFX[name])try{SFX[name](arg);}catch(e){}}
function buzz(ms){try{if(sndSet.buzz&&navigator.vibrate)navigator.vibrate(ms);}catch(e){}}

let heard=null, alarmAt=0;
function listen(){   // compare this frame with the last one and play what changed
  requestAnimationFrame(listen);
  const s=game.ships[me];
  const now={id:game.seed0, tick:game.tick, shots:s.stats.shots, landed:s.stats.landed, fixes:s.stats.fixes, air:s.stats.air, found:s.stats.found,
             holes:s.cells.filter(c=>c&&c.wall&&!c.gun&&(c.hole||c.hp<TUNE.wallHp)).length, up:s.crew.filter(c=>c.hp>0).length,
             balls:game.balls.length, over:game.over, active};
  const was=heard;heard=now;
  if(!was||was.id!==now.id||now.tick<was.tick||now.tick===was.tick)return;      // a new match, or nothing has moved
  if(now.shots>was.shots)sfx('shot');
  else if(now.balls>was.balls){                                                 // somebody else fired: quieter the further off they are
    const me=shipCentre(s), b=game.balls[game.balls.length-1], d=Math.hypot(b.x-me[0],b.y-me[1]);
    if(d<60)sfx('far',Math.max(0.15,1-d/60));
  }
  if(now.holes>was.holes){sfx('hit');buzz(60);}
  if(now.landed>was.landed)sfx('landed');
  if(now.fixes>was.fixes)sfx('fix');
  if(now.air>was.air)sfx('air');
  if(now.found>was.found)sfx('pickup');
  if(now.up<was.up){sfx('down');buzz([80,60,80]);}
  if(now.active!==was.active&&!replay)sfx('swap');
  if(now.up>0&&!now.over&&avgAir(s)<TUNE.lowAir&&now.tick-alarmAt>90){alarmAt=now.tick;sfx('alarm');}   // thin air: a double beep every second and a half
  if(now.over&&!was.over&&!replay)sfx(now.over==='won'?'win':now.over==='lost'?'lose':'draw');
}
requestAnimationFrame(listen);

// the volume slider and the vibrate box in Settings
function saveSound(){try{localStorage.setItem('dogfighter.sound',JSON.stringify(sndSet));}catch(e){}}
$('volIn').value=sndSet.vol;$('volOut').textContent=sndSet.vol?sndSet.vol:'off';$('buzzIn').checked=sndSet.buzz;
$('volIn').addEventListener('input',e=>{sndSet.vol=+e.target.value;$('volOut').textContent=sndSet.vol?sndSet.vol:'off';saveSound();});
$('volIn').addEventListener('change',()=>sfx('landed'));       // a sample at the new volume
$('buzzIn').addEventListener('change',e=>{sndSet.buzz=e.target.checked;saveSound();if(sndSet.buzz)buzz(60);});
