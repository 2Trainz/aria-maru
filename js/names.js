
const $=id=>document.getElementById(id);
const cv=$('cv'), ctx=cv.getContext('2d'), stage=$('stage');
const newSeed=()=>(Date.now()%2147483647)|0;
let me=0, net=null;   // which ship is yours (always the first, except in a shared match), and the shared match's table when the web page has joined one
const TEAM=['you','foe','foe2','foe3','foe4','foe5','foe6','foe7','foe8'];   // the plain ship colours, in starting order: yours (white), then orange, purple, teal, pink, olive, brown, grey, crimson
let setup={shape:'circle',size:'medium',difficulty:'lockin',personalities:['ledger','prosecutor','sunshine','weekend']};
// The five panelists fly in their own colours, whatever place they start in. Display only: it changes no rule.
const PANEL_COLOUR={ledger:'#79b8ff',prosecutor:'#ff7b6b',sunshine:'#ffc94d',weekend:'#6ee29a',dusty:'#e0a868'};
function rgbOf(h){h=String(h||'').trim();if(/^#[0-9a-f]{3}$/i.test(h))h='#'+h[1]+h[1]+h[2]+h[2]+h[3]+h[3];return /^#[0-9a-f]{6}$/i.test(h)?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null;}
function tooAlike(a,b){const p=rgbOf(a),q=rgbOf(b);return !!p&&!!q&&Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<50;}   // 50 is a little closer than the two nearest plain ship colours sit to each other
function tintsFor(kinds,mine){   // kinds: who flies each ship (nothing for a person); mine: which one is yours. Gives every ship a colour for the drawing (.c) and for the page (.css)
  mine=mine||0;const usual=si=>si===0?TEAM[mine]:TEAM[si];           // if yours is not the first ship, the first one takes the colour yours would have had
  if(!col.you)readColors();
  const out=[], panel=[], keys=[], plain=k=>({c:col[k],css:'var(--'+k+')'});
  out[mine]=plain(TEAM[0]);                                             // your ship is always white
  kinds.forEach((kind,si)=>{const pc=si!==mine&&PANEL_COLOUR[kind];if(pc&&!panel.includes(pc)){out[si]={c:pc,css:pc};panel.push(pc);}});   // each panelist once; a second ship flown by the same one takes a plain colour
  const clear=k=>!panel.some(p=>tooAlike(col[k],p)), take=(si,k)=>{out[si]=plain(k);keys.push(k);};
  kinds.forEach((kind,si)=>{if(!out[si]&&clear(usual(si)))take(si,usual(si));});                 // every other ship keeps its usual colour when it can
  kinds.forEach((kind,si)=>{if(!out[si])take(si,TEAM.slice(1).find(k=>!keys.includes(k)&&clear(k))||usual(si));});   // one that sits too close to a panelist in this match moves to a spare colour
  return out;
}
let tintMemo={g:null,sig:'',list:[]};
function shipTints(g){   // the colours for the match on screen, worked out once per match and again if the page's colours change
  const sig=TEAM.map(k=>col[k]).join()+me, H=g.opts.humans||1;
  if(tintMemo.g!==g||tintMemo.sig!==sig)tintMemo={g,sig,list:tintsFor(g.ships.map((s,si)=>si<H?null:s.bot.personality),me)};
  return tintMemo.list;
}
// A name's look is five separate parts. Any letters go with any colour, motion, frame and surround. Display only: it changes no rule.
const FONTS={   // n = label, f = the lettering (# is the size), size and gap tune how big and how spread it is
  bold:{n:'Bold',f:'700 #px "Space Grotesk",sans-serif'}, light:{n:'Light',f:'300 #px "Inter",sans-serif'}, slant:{n:'Slanted',f:'italic 700 #px "Space Grotesk",sans-serif'},
  serif:{n:'Serif',f:'900 #px "Playfair Display",serif',size:0.72}, mono:{n:'Mono',f:'600 #px "JetBrains Mono",monospace',size:0.66}, wide:{n:'Spaced',f:'400 #px "JetBrains Mono",monospace',size:0.6,gap:0.5},
  round:{n:'Round',f:'700 #px "Fredoka",sans-serif',size:0.95}, marker:{n:'Marker',f:'400 #px "Permanent Marker",cursive',size:0.85}, typed:{n:'Typewriter',f:'400 #px "Special Elite",monospace'},
  block:{n:'Block',f:'400 #px "Bungee",sans-serif',size:0.7}, pixel:{n:'Pixel',f:'400 #px "Press Start 2P",monospace',size:0.5}, stencil:{n:'Stencil',f:'400 #px "Black Ops One",sans-serif',size:0.75},
  script:{n:'Script',f:'400 #px "Pacifico",cursive',size:0.8}, future:{n:'Future',f:'700 #px "Orbitron",sans-serif',size:0.66}, spooky:{n:'Spooky',f:'400 #px "Creepster",cursive',size:0.9}
};
const COLORS={  // base = the plain colour (also used for frames), fx = a colour that changes per letter or over time, sw = the swatch on the button
  white:{n:'White',base:'#ffffff'}, ice:{n:'Ice',base:'#cfe3f5'}, red:{n:'Red',base:'#ff7b66'}, gold:{n:'Gold',base:'#ffd35c'}, green:{n:'Green',base:'#b9f5c8'},
  sand:{n:'Sand',base:'#d9c9a8'}, pink:{n:'Pink',base:'#ff8fd0'}, cyan:{n:'Cyan',base:'#6fe8ff'}, violet:{n:'Violet',base:'#b79bff'},
  rainbow:{n:'Rainbow',base:'#ffe27a',sw:'linear-gradient(90deg,#ff6a5c,#ffe27a,#7dffa0,#6fe8ff,#b79bff)',fx:(i,t,n,row)=>'hsl('+Math.round((t*50+i*40+row*120)%360)+',95%,72%)'},
  fire:{n:'Fire',base:'#ffb14a',sw:'linear-gradient(90deg,#ff5a3c,#ffd35c)',fx:(i,t)=>'hsl('+Math.round(22+18*Math.sin(t*7+i*1.9))+',100%,'+Math.round(62+8*Math.sin(t*11+i))+'%)'},
  sea:{n:'Sea',base:'#7fd6ff',sw:'linear-gradient(90deg,#4da3ff,#7dffd6)',fx:(i,t)=>'hsl('+Math.round(190+25*Math.sin(t*1.5+i*0.7))+',90%,72%)'},
  alarm:{n:'Low-energy alarm',base:'#ffffff',sw:'linear-gradient(90deg,#fff 50%,#ff5a4d 50%)',fx:(i,t,n,row,s)=>s.energy<3?(Math.sin(t*8)>0?'#ff5a4d':'#ffb0a8'):'#ffffff'}
};
const MOVES={   // fx says what each letter does: dx/dy = shift (in letter heights), rot = turn, alpha = how solid
  still:{n:'Still'},
  drift:{n:'Drift',fx:(i,t)=>({dx:Math.sin(t*0.5)*0.8,dy:Math.sin(t*0.9+i)*0.1,alpha:0.85})},
  wave:{n:'Wave',fx:(i,t,n,row)=>({dy:Math.sin(t*3+i*0.8+row*2)*0.14})},
  bounce:{n:'Bounce',fx:(i,t)=>({dy:-Math.abs(Math.sin(t*2.4+i*0.5))*0.2})},
  shake:{n:'Shake',fx:(i,t)=>({dx:Math.sin(t*41+i*7)*0.04,dy:Math.sin(t*37+i*11)*0.04})},
  chase:{n:'Chase lights',fx:(i,t,n)=>({alpha:(Math.floor(t*6)%n)===i?1:0.3})},
  tumble:{n:'Tumbled',fx:(i,t,n,row)=>({rot:Math.sin(i*12.9898+row*78.233)*0.22,dy:Math.sin(i*4.1+row)*0.1})},
  swing:{n:'Swing',fx:(i,t)=>({rot:Math.sin(t*2.2+i*0.6)*0.2})},
  worn:{n:'Worn',fx:i=>({alpha:0.35+0.55*Math.abs(Math.sin(i*2.7+1))})},
  flicker:{n:'Flicker',fx:(i,t)=>({alpha:Math.sin(t*13+i*5)*Math.sin(t*3.1+i)>0.55?0.25:1})},
  pulse:{n:'Pulse',fx:(i,t)=>({alpha:0.6+0.4*Math.sin(t*3)})},
  type:{n:'Typed out',fx:(i,t,n)=>({alpha:i<=Math.floor(t*4)%(n+5)?1:0})}
};
const FRAMES={none:{n:'None'},under:{n:'Underline'},box:{n:'Box'},plate:{n:'Dark plate'},brackets:{n:'Brackets'},ruled:{n:'Ruled lines'},tilt:{n:'Tilted'}};
const EXTRAS={none:{n:'Nothing'},rays:{n:'Rays on the gun'},laser:{n:'Aim line'},dust:{n:'Dust'},orbit:{n:'Orbiting dots'},twinkle:{n:'Twinkles'}};
const mk=(font,color,move,frame,extra)=>({font,color,move,frame,extra});
const LOOKS={   // ready-made mixes of the five parts; picking one just sets the parts, which you can then change
  plain:{n:'Plain',p:mk('bold','white','still','none','none')}, drifting:{n:'Drifting',p:mk('light','ice','drift','none','none')}, chase:{n:'Chase',p:mk('slant','red','chase','none','none')},
  treasure:{n:'Treasure',p:mk('serif','gold','bounce','none','none')}, marksman:{n:'Marksman',p:mk('wide','white','still','none','laser')}, books:{n:'Bookkeeper',p:mk('mono','green','still','ruled','none')},
  stamp:{n:'Stamp',p:mk('serif','white','still','box','none')}, sunny:{n:'Sunny',p:mk('round','rainbow','wave','none','rays')}, marker:{n:'Marker',p:mk('marker','gold','tumble','none','none')},
  worn:{n:'Worn',p:mk('typed','sand','worn','none','dust')}, arcade:{n:'Arcade',p:mk('pixel','cyan','type','none','twinkle')}, neon:{n:'Neon',p:mk('future','pink','pulse','under','orbit')},
  haunted:{n:'Haunted',p:mk('spooky','green','shake','none','dust')}, warpaint:{n:'Warpaint',p:mk('stencil','red','still','brackets','none')}, diner:{n:'Diner',p:mk('script','pink','swing','under','none')},
  hazard:{n:'Hazard',p:mk('block','gold','flicker','plate','none')}, bonfire:{n:'Bonfire',p:mk('block','fire','wave','none','none')}, lowfuel:{n:'Fuel gauge',p:mk('mono','alarm','still','box','none')},
  tide:{n:'Tide',p:mk('script','sea','drift','none','twinkle')}, wanted:{n:'Wanted',p:mk('typed','sand','still','tilt','none')}
};
const PARTS={look:['Looks',LOOKS],font:['Letters',FONTS],color:['Colour',COLORS],move:['Motion',MOVES],frame:['Frame',FRAMES],extra:['Around it',EXTRAS]};
const OLD_STYLE={you:'plain',drifter:'drifting',hunter:'chase',hoarder:'treasure',sniper:'marksman',ledger:'books',prosecutor:'stamp',sunshine:'sunny',weekend:'marker',dusty:'worn'};
let myShip=Object.assign({name:'YOU'},LOOKS.plain.p);        // what is painted on your own deck
try{
  const m=JSON.parse(localStorage.getItem('dogfighter.ship'));
  if(m&&typeof m.name==='string'){
    myShip.name=m.name.slice(0,18);
    if(OLD_STYLE[m.style])Object.assign(myShip,LOOKS[OLD_STYLE[m.style]].p);            // a look saved by an older version
    for(const k of ['font','color','move','frame','extra'])if(typeof m[k]==='string'&&PARTS[k][1][m[k]])myShip[k]=m[k];
  }
}catch(e){}
function myStyle(m){   // put your five parts together into one deck-paint style (or another person's, in a shared match)
  m=m||myShip;const F=FONTS[m.font],C=COLORS[m.color],M=MOVES[m.move],fr=m.frame;
  return {font:F.f,size:F.size,gap:F.gap,color:C.base,
    fx:(i,t,n,row,s)=>{const a=M.fx?M.fx(i,t,n,row,s):{};if(C.fx)a.color=C.fx(i,t,n,row,s);return a;},
    frame:fr==='tilt'||fr==='ruled'||fr==='none'?null:fr, tilt:fr==='tilt'?[-0.08,0.08]:null, extras:[m.extra,fr==='ruled'?'ruled':'']};
}
const NAME_A=['Leaky','Loose','Second','Last','Brave','Rusty','Lucky','Quiet','Crooked','Borrowed','Stubborn','Dizzy','Patched','Thin','Spare','Late'];
const NAME_B=['Kettle','Rivet','Wind','Gasp','Sparrow','Biscuit','Lantern','Bucket','Comet','Teapot','Anvil','Noodle','Bank Shot','Airlock','Breath','Rebound'];
function myLabel(m){return (m||myShip).name.replace(/\{\w\}/g,'').replace(/\s+/g,' ').trim()||(m?'Guest':'You');}   // the name without its live numbers, for lists
function otherLook(g,si){return si!==me&&si<(g.opts.humans||1)&&net&&net.looks&&net.looks[si]||null;}   // another person's ship in a shared match: the name and parts they chose
function shipLabel(g,si){const o=otherLook(g,si);return si===me?myLabel():o?myLabel(o):si<(g.opts.humans||1)?'Player '+(si+1):PERSONALITIES[g.ships[si].bot.personality].name;}   // any ship's name, for lists
function myRows(ship,m){   // your name as two lines of deck paint, live numbers filled in, split at the space nearest the middle
  const txt=((m||myShip).name.trim()||(m?'GUEST':'YOU')).replace(/\{(\w)\}/g,(m,k)=>k==='e'?ship.energy:k==='a'?Math.round(avgAir(ship)):k==='t'?clock(game.tick):k==='k'?ship.stats.downed:m);
  if(txt.length<=8||!txt.includes(' '))return [txt,''];
  let cut=-1;for(let i=0;i<txt.length;i++)if(txt[i]===' '&&(cut<0||Math.abs(i-txt.length/2)<Math.abs(cut-txt.length/2)))cut=i;
  return [txt.slice(0,cut),txt.slice(cut+1)];
}
