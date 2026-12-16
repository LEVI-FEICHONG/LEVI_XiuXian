'use strict';
const {drawLandscape}=require('./landscape');
const W=720,H=400,TAU=Math.PI*2;
const TOUCH_SECONDS=2.2;
const {sin,cos}=Math;
const IVORY='#fff6da',GOLD='#ffcf78',INK='#082230';
// 从暗鳍到鳞片高光，顺序与引擎的五种功法一致。
const inks=[
  ['#571e36','#bc3745','#ff795b','#ffc79c'],
  ['#102f61','#136ba3','#43cafa','#beefff'],
  ['#33255c','#7144bf','#be93ff','#efe0ff'],
  ['#063d44','#098b88','#43e3c2','#c7ffdf'],
  ['#72312a','#ce691e','#ffbc49','#fff1b7']
];
const colors=inks.map(p=>p[2]);

function path(g,points,fill,line,w=1){
  g.beginPath();
  g.moveTo(points[0][0],points[0][1]);
  for(let i=1;i<points.length;i++){
    const a=points[i];
    if(a.length===2)g.lineTo(a[0],a[1]);
    else if(a.length===4)g.quadraticCurveTo(...a);
    else g.bezierCurveTo(...a);
  }
  if(fill){g.closePath();g.fillStyle=fill;g.fill();}
  if(line){g.strokeStyle=line;g.lineWidth=w;g.stroke();}
}
function dot(g,x,y,r,fill,stroke,w=1){
  g.beginPath();g.arc(x,y,r,0,TAU);
  if(fill){g.fillStyle=fill;g.fill();}
  if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke();}
}
function grad(g,x,y,X,Y,...stops){
  const shade=g.createLinearGradient(x,y,X,Y);
  stops.forEach((c,i)=>shade.addColorStop(i/(stops.length-1),c));
  return shade;
}
function glow(g,x,y,r,c,opacity,edge='rgba(0,0,0,0)'){
  const light=g.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,c);light.addColorStop(1,edge);
  g.save();g.globalAlpha*=opacity;
  g.fillStyle=light;g.fillRect(x-r,y-r,r*2,r*2);g.restore();
}
function star(g,x,y,r,c){
  path(g,[[x,y-r],[x+r*.12,y-r*.1,x+r*.7,y],[x+r*.12,y+r*.1,x,y+r],
    [x-r*.12,y+r*.1,x-r*.7,y],[x-r*.12,y-r*.1,x,y-r]],c);
}
function pearl(g,x,y,r,c){
  glow(g,x,y,r*3.6,c,.75);
  dot(g,x,y,r*1.27,null,GOLD,1.1);
  const gem=g.createRadialGradient(x-r*.3,y-r*.4,.1,x,y,r);
  gem.addColorStop(0,'#ffffff');gem.addColorStop(.44,IVORY);gem.addColorStop(1,c);
  dot(g,x,y,r,gem,IVORY,1.4);
  star(g,x+r*.55,y-r*.68,r*.77,'white');
}

// 两条独立摆动的鳍缘之间插值，鳍条随外缘伸展。
function fin(g,x,y,a,b,c,shine=GOLD,ribs=7){
  const shade=grad(g,x,y,a[4],a[5],c[0],c[1],c[2],c[3]);
  g.save();
  g.globalAlpha*=.9;
  const rim=[(a[4]+b[4])/2-12,(a[5]+b[5])/2,b[4],b[5]];
  path(g,[[x,y],a,rim,[b[2],b[3],b[0],b[1],x,y]],shade,shine,1.6);
  g.globalAlpha*=.52;
  for(let i=1;i<ribs;i++){
    const f=i/ribs;
    const ray=a.map((v,j)=>v+(b[j]-v)*f);
    ray[4]-=24*f*(1-f);
    path(g,[[x,y],ray],null,i%2?IVORY:c[0],i%2 ? .94 : 1.28);
  }
  g.restore();
}
function eye(g,x,y,r,c){
  dot(g,x,y,r+2.5,INK,GOLD,1.7);
  dot(g,x,y,r,c);
  dot(g,x+r*.18,y-r*.08,r*.76,'#051525');
  dot(g,x+r*.34,y-r*.46,r*.26,'#ffffff');
}
function scaleField(g,from,to,top,bottom,size,edge,light){
  g.save();g.clip();
  for(let j=0;top+j*size*1.05<bottom;j++){
    const y=top+j*size*1.05;
    for(let x=from+(j%2)*size;x<to;x+=size*2){
      const d=y+sin(x*.018)*8;
      path(g,[[x-size,d],[x,d+size*1.45,x+size,d]],null,edge,1.15);
      if((j+Math.floor(x/size))%5===0)dot(g,x,d+size*.46,1.65,light);
    }
  }
  g.restore();
}
// 珠光追随实际吻部，依次应用头部姿态和整条鱼的变换。
function project(x,y,dx,dy,angle,scale){
  return {x:x+scale*(dx*cos(angle)-dy*sin(angle)),y:y+scale*(dx*sin(angle)+dy*cos(angle))};
}
function koi(g,r,c,t,chase){
  const phase=t*3.5+chase*2.2,beat=sin(phase),sway=sin(phase-.85);
  const long=r>0,high=r>=2,gilded=r===4;
  const trim=gilded?GOLD:c[3],width=[.82,.91,.94,.98,1][r];
  const tail=long?90:152,drift=beat*(long?23:14);
  const angle=-.04+.036*sin(t*1.5),center=long?331:362;
  g.save();g.translate(360,198);g.rotate(angle);g.scale(width,width);
  g.translate(-center,-195);
  // 尾鳍的远端比根部滞后一拍，左右尾叶有不同的摆幅。
  if(r===3){
    for(let i=-2;i<=2;i++){
      const y=201+drift+39*i,x=65+13*i*i;
      fin(g,269,211,[202,205+8*i,158,y-45,x,y-24],
        [206,216+10*i,171,y+40,x+4,y+26],c,GOLD,9);
      const tip=y+5;
      dot(g,x+25,tip,6,c[0],GOLD,1.7);
      dot(g,x+25,tip,2.9,IVORY);
    }
  }else{
    const end=long?110:145;
    fin(g,279,212,[214,207+drift,185,end+drift,tail,end-16+drift],
      [239,218,168,222+drift,tail+35,end+22+drift],c,trim,10);
    fin(g,270,209,[202,207+drift,168,276+drift,tail-2,249+drift],
      [207,233,187,321+drift,tail+20,285+drift],c,trim,9);
  }
  if(long&&r!==3){
    fin(g,272,211,[205,190+drift,99,229+drift,52,175+drift],
      [215,236+drift,126,242+drift,67,206+drift],c,IVORY);
    path(g,[[278,210],[183,211+drift,100,77+drift,38,105+drift]],null,GOLD,1.5);
    path(g,[[270,215],[162,274+drift,117,343+drift,48,294+drift]],null,c[3],1.4);
  }
  const crest=high?56+9*sway:103+6*sway;
  fin(g,457,152,[416,119,366,crest,288,crest+14],
    [379,141,364,187,268,157+beat*8],c,trim,10);
  if(high){
    for(let k=0;k<4;k++){
      const x=369-k*22,y=crest+k*10;
      path(g,[[416-k*24,145+k*11],[389-k*22,y+22,x-16,y-22,x-36,y-17],
        [x+11,y+14,384-k*22,166+k*10]],k%2?c[1]:c[2],GOLD,1.2);
    }
  }
  fin(g,368,233,[328,256,310,267,258,273+drift*.55],
    [330,241,296,234,268,253+drift*.35],c,trim);
  fin(g,471,207,[493,221,490,262,432,281+sway*8],
    [454,246,456,267,418,278+sway*8],c,trim);
  const body=[[244,206],[316,193,347,116,452,126],[505,130,523,146,560,174],
    [577,185,562,191],[571,197,553,204],[505,252,410,268,347,245],
    [295,228,275,216,244,219],[255,214,244,206]];
  path(g,body,grad(g,400,122,423,258,c[0],gilded?'#cf6c25':c[1],
    gilded?'#f9b943':c[2],gilded?'#ffe498':c[3],IVORY,'#c19a65'),trim,2);
  scaleField(g,250,475,124,254,gilded?10:12,gilded?'#a24f22':'rgba(4,33,62,.34)',IVORY);
  // 背部锦斑和侧线。
  path(g,[[276,204],[332,186,376,109,476,134],[446,137,431,152,429,169],
    [403,136,391,187,365,172],[339,163,327,199,276,204]],gilded?c[1]:c[0],trim,1.5);
  path(g,[[261,211],[353,208,412,157,481,179]],null,IVORY,2.1);
  if(high){
    for(let i=0;i<6;i++){
      const x=299+i*27,y=207-i*6;
      path(g,[[x-10,y],[x,y-6],[x+11,y],[x,y+5]],gilded?'#843e22':c[0],GOLD,1.5);
      dot(g,x,y,2.4,IVORY);
    }
  }
  path(g,[[469,130],[512,134,539,159,561,175],[568,182,561,190],
    [569,195,548,207],[519,226,488,238,455,235],[487,202,441,180,469,130]],
    grad(g,507,135,492,235,c[1],c[3],IVORY,'#eec18c'),trim,1.6);
  path(g,[[475,144],[455,176,501,195,466,229]],null,c[0],2.1);
  path(g,[[486,151],[514,137,533,160,548,170],[522,163,504,169,486,151]],c[1],GOLD,1.3);
  path(g,[[558,191],[544,194,536,190]],null,INK,2);
  dot(g,548,179,1.8,INK);eye(g,518,177,9,GOLD);
  if(long){
    path(g,[[548,198],[585,210,564,263+beat*8,609,232+sway*9]],null,trim,1.8);
    path(g,[[551,193],[576,194,589,219+sway*7,604,200]],null,GOLD,1.1);
  }
  fin(g,460,203,[410,208,402,256,335,288+16*sway],
    [434,266,421,285,349,301+16*sway],c,trim,10);
  if(gilded){
    fin(g,452,210,[411,239,430,304,311,326+beat*8],
      [443,271,399,317,328,330+beat*8],c,GOLD);
    for(let i=0;i<5;i++)star(g,316+31*i,192-10*i,5+sin(i+t*3)*2,IVORY);
  }
  if(r>=3)pearl(g,416,184,13+1.8*sin(t*2.1),gilded?c[2]:'#ff8248');
  g.restore();
  return project(360,198,562-center,-4,angle,width);
}

function claw(g,node,c,front,t){
  const x=node.x,y=node.y,dx=front?1:-1;
  g.save();g.translate(x,y);g.scale(dx,1);g.rotate(.16*sin(t*2+(front?0:2)));
  path(g,[[-12,0],[-12,19,-35,28,-24,46],[-12,57,16,42,25,56],
    [37,48],[17,34,-8,36,-7,33],[13,19,14,2]],c[1],GOLD,2);
  path(g,[[-4,4],[-4,26,-39,49,19,44]],null,c[3],4);
  for(let i=-1;i<=1;i++){
    g.save();g.translate(27,50);g.rotate(.64*i);
    path(g,[[-5,-4],[12,-10,22,1,18,17],[15,6,6,3,-5,4]],IVORY,GOLD,1.3);
    g.restore();
  }
  g.restore();
}
function dragonHead(g,r,c,t){
  const king=r===7,crest=r>=6,air=sin(t*2);
  const mane=king?['#924220','#ea8c34','#ffca66',IVORY]:c;
  // 云鬃、鹿角、吻须分别摆动，龙首与颈部共用一个运动锚点。
  for(let i=0;i<(crest?8:4);i++){
    const x=-63-i%3*15-(king?25:0),y=-47+i*14;
    const d=sin(i*.9+t*3)*10;
    fin(g,10,-24+i*6,[x*.46,y-12,x*.68,y+16+d,x,y-17+d],
      [x*.25,y+18,x*.77,y+31+d,x+12,y+5+d],mane,GOLD,4);
  }
  for(let k=0;k<2;k++){
    g.save();g.translate(15-k*26,-19+k*6);g.scale(k ? .96 : .76,king?1:.72);
    path(g,[[6,2],[-10,-22,-36,-34,-43,-70],[-49,-51,-39,-44],
      [-68,-48,-77,-64],[-79,-49,-61,-41],[-88,-34,-98,-47],
      [-91,-23,-47,-35,-36,-26],[-10,-9,-11,7]],
      grad(g,-45,-63,-18,-4,IVORY,GOLD,'#ae5219'),IVORY,1.6);
    g.restore();
  }
  path(g,[[-29,-8],[-62,-36,-60,-17,-78,-24],[-69,0,-43,11,-26,7]],c[2],GOLD,2);
  path(g,[[0,11],[14,27,74,35,82,22],[85,41,53,44,22,40],[-10,40,-19,14]],c[3],GOLD,2);
  path(g,[[11,19],[37,25,67,20,81,18],[79,27,67,30,48,30],[24,31,15,21]],'#591f30');
  for(let i=0;i<4;i++){
    const x=37+i*11;
    path(g,[[x,17],[x+4,i===3?32:26],[x+8,18]],IVORY);
  }
  path(g,[[-42,11],[-35,-24,-19,-42,12,-39],[33,-38,34,-16,57,-10],
    [78,-23,94,-8,85,7],[88,25,59,17,44,17],[12,13,18,43,-15,33],
    [-31,29,-35,15,-42,11]],
    grad(g,20,-36,20,37,c[1],c[2],c[3],IVORY),GOLD,2.5);
  path(g,[[-21,-4],[1,-22,22,1,46,-2],[10,18,0,9,-21,-4]],c[0]);
  eye(g,15,-6,7,king?'#fa6c34':GOLD);
  path(g,[[28,-10],[8,-13,3,-23,-23,-25],[-5,-35,22,-30,29,-13]],mane[2],IVORY,1.7);
  path(g,[[60,-6],[71,-14,79,-8,77,-2],[72,-6,65,-3,60,-6]],INK);
  for(let i=0;i<3;i++){
    path(g,[[-8,14+i*7],[-33,15+i*8,-41,27+i*13,-75,13+i*17+air*5],
      [-45,9+i*11,-42,3+i*10,-24,2+i*7]],mane[2-i%2],IVORY,1.4);
  }
  path(g,[[58,4],[108,-36,133,0,100,20],[53,46,45,69,13,81+9*air]],null,GOLD,2);
  path(g,[[56,8],[108,16,110,59,76,74],[27,99,7,71,-15,89+air*8]],null,IVORY,1.4);
  if(king){
    path(g,[[41,41],[46,52,27,64,7,64+air*5],[22,53,25,49,19,40]],GOLD,IVORY);
    pearl(g,106,63+air*7,10,c[2]);
  }
}
function dragon(g,r,c,t,chase){
  const king=r===7, crest=r>=6;
  const points=[],n=54;
  for(let i=0;i<=n;i++){
    const u=i/n;
    const x=112+422*u;
    const y=221-u*48+(crest?61:39)*sin(u*TAU*1.33-1.45*t+.35-chase*.9)*sin(.35+u*2.74);
    points.push({x,y,r:(6+Math.pow(u,.65)*24)*(king?1:crest ? .9 : .78)});
  }
  for(let i=0;i<=n;i++){
    const p=points[i],prev=points[Math.max(0,i-1)],next=points[Math.min(n,i+1)];
    const angle=Math.atan2(next.y-prev.y,next.x-prev.x);
    p.nx=-sin(angle)*p.r;p.ny=cos(angle)*p.r;
  }
  const edge=(p,f)=>[p.x+p.nx*f,p.y+p.ny*f];
  function ribbon(from,to,color){
    path(g,points.map(p=>edge(p,from)).concat(points.slice().reverse().map(p=>edge(p,to))),color);
  }
  const root=points[0];
  for(let i=-1;i<=1;i++){
    const y=root.y+i*39+sin(t*3+i)*14;
    fin(g,root.x+10,root.y,[84,root.y-20,61,y-15,28,y-4],
      [84,root.y+12,59,y+25,43,y+9],c,GOLD,5);
  }
  for(let i=3;i<n-2;i+=2){
    const p=points[i],h=(crest?26:13)+sin(i*2+t*3)*6;
    const a=edge(p,-.74);
    path(g,[a,[a[0]-18,a[1]-h*.2,a[0]-26,a[1]-h],[a[0]-7,a[1]-h*.6,a[0]+6,a[1]]],
      king?GOLD:c[2],IVORY,1.1);
  }
  if(crest)claw(g,points[17],c,false,t);
  ribbon(-1.04,1.05,GOLD);
  ribbon(-.98,.99,c[0]);
  ribbon(-.87,.91,c[1]);
  ribbon(-.45,.9,c[2]);
  ribbon(.29,.97,king?'#f8cc7c':c[3]);
  ribbon(.64,.87,IVORY);
  for(let i=2;i<n-1;i++){
    const p=points[i];
    path(g,[edge(p,.38),edge(points[i+1],.64).concat(edge(p,.97))],null,'rgba(66,30,14,.45)',1.25);
    if(i%2===0){
      for(let k=0;k<2;k++){
        const mid=-.6+k*.52;
        const a=edge(p,mid-.26),b=edge(p,mid+.26);
        path(g,[a,[p.x-12+p.nx*mid,p.y+p.ny*mid,...b]],null,king?GOLD:c[3],1.6);
      }
      if(crest&&i%6===0)star(g,p.x,p.y,king?7:5,IVORY);
    }
  }
  if(crest)claw(g,points[38],c,true,t);
  if(r===6){
    for(let i=0;i<3;i++){
      const p=points[12+i*13];
      const y=p.y-p.r-18+sin(i+t*4)*3;
      path(g,[[p.x-42,y-26],[p.x-14,y-3],[p.x-24,y-3],[p.x+18,y+14]],null,c[3],2.5);
    }
  }
  const head=points[n],angle=.06*sin(t*1.45)-.06;
  g.save();g.translate(head.x,head.y);g.rotate(angle);
  dragonHead(g,r,c,t);g.restore();
  return project(head.x,head.y,81,22,angle,1);
}
function playWithPearl(g,touch,mouth,c){
  const {x,y,age}=touch;
  g.save();
  g.translate(x,y);g.scale(1,.47);
  for(let i=0;i<3;i++){
    const wave=age-.16*i;
    if(wave<0||wave>1)continue;
    g.save();
    g.globalAlpha*=.9*(1-wave);
    dot(g,0,0,6+105*wave,null,i===1?GOLD:IVORY,3);
    g.restore();
  }
  g.restore();
  if(age>1.65)return;
  const rise=Math.min(64,Math.min(y,mouth.y)*.72);
  for(let i=10;i>=0;i--){
    const u=(age-.024*i)/1.1;
    if(u<0||u>1)continue;
    const v=u*u*(3-2*u);
    const px=x+(mouth.x-x)*v,py=y+(mouth.y-y)*v-rise*4*v*(1-v);
    if(!i)pearl(g,px,py,11-5*v,c[2]);
    else dot(g,px,py,4.5-i*.37,i%2?GOLD:IVORY);
  }
  if(age>.95){
    const p=(age-.95)/.7;
    g.save();g.globalAlpha*=sin(Math.PI*p);
    glow(g,mouth.x,mouth.y,56,GOLD,.87);
    for(let i=0;i<10;i++){
      const a=i*TAU/10+p*.4,d=10+(i%2?58:39)*p;
      star(g,mouth.x+cos(a)*d,mouth.y+sin(a)*d,8,i%2?GOLD:IVORY);
    }
    g.restore();
  }
}
// 性格只改变游动节拍，水面、投珠和突破始终按实际时间播放。
function swimTime(t,trait){
  switch(trait){
    case 0:return t*1.24+.09*sin(3*t);
    case 1:return t+.36*sin(2*t);
    case 2:return t*.83;
    case 3:return t*.66+.12*sin(.9*t);
    case 4:return t*1.08+.25*sin(t);
    default:return t;
  }
}
function moodMarks(g,mood,mouth,t){
  const x=Math.min(W-40,mouth.x+9),y=Math.max(62,mouth.y-61);
  g.save();g.translate(x,y);
  if(mood==='calm'||mood==='glad'){
    const happy=mood==='glad';
    for(let i=0;i<(happy?4:1);i++){
      const p=(t*(happy ? .52 : .35)+i*.25)%1;
      const u=sin(8*p+i)*9,v=15-p*64,r=4+p*5;
      g.save();g.globalAlpha*=sin(Math.PI*p);
      dot(g,u,v,r,'rgba(95,216,231,.35)',IVORY,1.6);
      dot(g,u-r*.3,v-r*.4,1.7,'white');
      g.restore();
    }
  }else if(mood==='excited'){
    for(let i=0;i<2;i++){
      const p=(t*.6+.5*i)%1;
      g.save();g.translate((i?1:-1)*11,13-p*54);g.rotate(i ? .26 : -.2);
      g.globalAlpha*=sin(p*Math.PI);
      path(g,[[0,10],[-26,-8,-6,-17,0,-8],[6,-17,26,-8,0,10]],'#ff7986',IVORY,2);
      dot(g,-6,-6,2,'white');g.restore();
    }
  }else if(mood==='proud'){
    g.translate(-33,-16+sin(t*2)*4);
    path(g,[[-26,-8],[-9,4],[0,-16],[11,4],[27,-8],[19,11],[-19,11]],'#c2762e',GOLD,2);
    for(let i=-1;i<=1;i++)star(g,i*26,i?-9:-18,8+sin(4*t+i)*3,IVORY);
    dot(g,0,3,4,'#6be7da',IVORY,1.6);
  }
  g.restore();
}

function fireflies(g,t){
  for(let i=0;i<3;i++){
    const a=t*1.6+i*2;
    g.save();g.translate((i-1)*32+sin(a)*8,-(i%2)*19+cos(a*1.3)*11);
    g.rotate(.5*sin(a));g.scale(i===1?1:.72,i===1?1:.72);
    glow(g,0,3,32,'#d6ff58',.77+.2*sin(a*3));
    for(const side of [-1,1]){
      const v=-10+6*sin(24*t);
      path(g,[[0,-7],[side*14,v-9,side*18,v+9,0,-2]],'#b6f4d3',IVORY);
    }
    dot(g,0,-7,4,'#173f40',GOLD);dot(g,0,3,6,'#ebff69',IVORY,1.6);
    star(g,0,3,9,IVORY);g.restore();
  }
}
function blossom(g,t){
  path(g,[[0,8],[-10,-20,-40,-19],[-36,4,-1,8]],'#3f9f87',GOLD,1.5);
  path(g,[[6,7],[17,-11,37,-8],[22,14,6,7]],'#86c89b',GOLD,1.5);
  g.rotate(.14*sin(t));
  const pink=grad(g,0,-31,0,0,'#fff2df','#ff94a9','#d63666');
  for(let i=0;i<5;i++){
    g.rotate(TAU/5);
    path(g,[[0,0],[-23,-18,-9,-36,0,-26],[9,-36,23,-18,0,0]],pink,IVORY,1.3);
    path(g,[[0,0],[4,-14]],null,GOLD,1.6);dot(g,4,-14,2,GOLD);
  }
  dot(g,0,0,6,'#ec953b',GOLD,2);star(g,0,0,9,IVORY);
}
function paperBoat(g,t){
  g.rotate(.07*sin(2*t));
  path(g,[[-45,-11],[0,-3],[44,-13],[25,13],[-24,13]],'#d9a474',GOLD,1.7);
  path(g,[[-22,3],[3,-31],[23,4]],'#fff7df',GOLD,1.5);
  path(g,[[3,-31],[23,4],[2,7]],'#bde5f5');
  path(g,[[-45,-11],[25,13],[-24,13]],'#afdce8',IVORY,1.5);
  path(g,[[44,-13],[25,13],[-24,13]],'#ffebc5',IVORY,1.5);
  path(g,[[3,-29],[1,6]],null,'#9bbacf',1.8);
  star(g,2,-9,8,'#db6750');
}
function snowCrystal(g,t){
  g.rotate(.41*t);
  for(let i=0;i<6;i++){
    g.rotate(TAU/6);
    const points=[[0,-31],[5,-15],[12,-11],[3,-6],[0,0],[-3,-6],[-12,-11],[-5,-15]];
    path(g,points,'#86dafa',IVORY,1.5);
    path(g,[[-8,-24],[0,-17],[8,-24]],null,'#d7fbff',2.7);
    dot(g,0,-32,2.5,IVORY);
  }
  dot(g,0,0,8,'#117ca6',IVORY,2);star(g,0,0,8,IVORY);
}
function lotusBloom(g,t){
  path(g,[[4,9],[52,-6,63,24,2,20],[-51,22,-56,-5,-4,7],[0,12]],'#136b67','#79e2aa',1.6);
  for(const i of [-3,3,-2,2,-1,1,0]){
    g.save();g.translate(0,13);g.rotate(i*(.46+.04*sin(t)));
    const tip=-42+Math.abs(i)*2;
    path(g,[[0,0],[-14,-9,-12,-19,0,tip],[12,-19,14,-9,0,0]],
      grad(g,0,tip,0,0,IVORY,'#66f6ee','#087497'),IVORY,1.6);
    g.restore();
  }
  star(g,0,6,12,GOLD);
}
function stardust(g,t){
  g.rotate(.17*sin(t));
  path(g,[[-10,-20],[-12,-32],[12,-32],[10,-20]],'#a86330',GOLD,2);
  path(g,[[-10,-21],[-10,-14],[-34,-2,-27,26,0,26],[27,26,34,-2,10,-14],[10,-21]],
    grad(g,-22,0,22,0,'#89b5c1','#284f75','#20445b'),IVORY,2);
  path(g,[[-20,4],[-4,-5,7,11,20,1],[18,28,-15,29,-20,4]],
    grad(g,0,1,0,22,IVORY,GOLD,'#dc7a35'));
  path(g,[[-13,-20],[13,-20],[23,-26],[21,-12],[13,-20],[26,-7]],null,'#ff8666',3);
  for(let i=0;i<6;i++)star(g,14*cos(i*9),10+sin(t*2+i)*9-i*2,4+2*sin(t*3+i),IVORY);
  star(g,-12,-7,9,GOLD);
}
function mapleLeaf(g,t){
  g.rotate(-.6+.28*sin(t));
  path(g,[[0,9],[2,19,-4,31]],null,GOLD,3);
  const points=[[0,11],[-24,9],[-18,3],[-35,-10],[-14,-7],[-22,-27],[-6,-16],[0,-36],
    [7,-16],[22,-27],[14,-7],[35,-10],[18,3],[24,9]];
  path(g,points,grad(g,0,-34,0,11,'#ffbc42','#ff5726','#a01534'),GOLD,2);
  for(let i=1;i<points.length;i+=2)path(g,[[0,10],points[i]],null,'#ffd889',1.3);
}
function windChime(g,t){
  g.translate(72,-2);g.rotate(.14*sin(t*1.5));
  path(g,[[0,0],[0,72]],null,GOLD,2.5);
  dot(g,0,17,5,'#e76752',GOLD,1.5);
  path(g,[[-25,51],[-16,44,-26,22,0,22],[26,22,16,44,25,51],[0,58,-25,51]],
    grad(g,-24,0,24,0,'#10506b','#5cd7ca','#164354'),GOLD,2);
  path(g,[[-19,44],[0,50,19,44]],null,IVORY,1.5);
  star(g,0,36,9,IVORY);
  g.translate(0,65);g.rotate(.18*sin(t*1.5-.8));
  const wave=6*sin(t*2);
  path(g,[[-7,0],[-10,25,wave-7,45],[wave+7,43],[4,23,7,0]],'#f06e62',GOLD,1.5);
  star(g,-2,19,8,IVORY);dot(g,0,-5,4,GOLD);
}
const charms=[fireflies,blossom,paperBoat,snowCrystal,lotusBloom,stardust,mapleLeaf,windChime];
function keepsake(g,id,t){
  if(!Number.isInteger(id)||!charms[id])return;
  g.save();
  if(id!==7){
    g.translate(607+sin(.8*t)*9,338+cos(1.8*t)*3);
    for(let i=0;i<3;i++){
      const w=37-9*i+6*sin(t*2-i),y=22+i*5;
      path(g,[[-w,y],[0,y+2,w,y]],null,'rgba(207,240,255,.5)',1.5);
    }
    glow(g,0,0,52,'#a9ebe6',.38);
    star(g,-34,-23,6+3*sin(t*3),IVORY);
    star(g,30,10,7+3*cos(t*3),GOLD);
  }
  charms[id](g,t);
  g.restore();
}

function moonPendant(g,t){
  const phase=1.42*t;
  for(let i=12;i>=0;i--){
    const a=phase-i*.12,x=220+48*cos(a),y=68+19*sin(a);
    if(i)dot(g,x,y,3.7-.24*i,i%3?'#9cffe5':GOLD);
    else g.translate(x,y);
  }
  g.rotate(-.35+.23*sin(phase));
  glow(g,0,0,71,'#47e8c7',.66,'rgba(71,232,199,0)');
  path(g,[[4,-34],[-41,-33,-46,25,-6,32],[13,36,31,21,32,2],
    [16,26,-16,11,-15,-12],[-14,-24,-8,-31,4,-34]],
    grad(g,-28,-25,15,31,IVORY,'#28e3be','#047d80','#7cffe2'),GOLD,2.5);
  path(g,[[-18,-22],[-38,0,-19,32,11,24]],null,IVORY,1.6);
  dot(g,-22,10,4,'#146a68',GOLD,2);
  pearl(g,10,-9,9+sin(3*t),'#57d5dc');
  star(g,-19,-24,9+sin(4*t)*3,IVORY);
}
function cloudSash(g,t){
  const wave=sin(2.8*t)*12,tip=sin(2.8*t-1)*21;
  path(g,[[420,201],[384,275,377,302,276,316],[337,330,417,296,440,213]],
    grad(g,340,242,377,300,'#a32455','#ffa381','#bb2d50'),GOLD,2);
  g.translate(280,318);
  // 绶带两端的起伏比结扣处滞后，金线沿着绸面走。
  path(g,[[0,0],[-94,-30+wave,-97,80,-223,-1+tip],
    [-144,16+tip,-70,-89+wave,0,0]],grad(g,-220,0,0,0,'#b4fff4','#119b9a','#094667'),GOLD,2);
  path(g,[[0,0],[-86,42+wave,-164,-70+tip,-244,-4+tip],[-211,-13+tip],[-224,12+tip],
    [-150,-33+tip,-71,86+wave,0,0]],grad(g,-220,0,0,0,'#ffb880','#cc3353','#ff9b67','#bb2c53'),GOLD,2);
  path(g,[[0,0],[-81,53+wave,-164,-56+tip,-211,-13+tip]],null,IVORY,1.3);
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    path(g,[[0,2],[14,-18,35,-16,32,-4],[31,5,21,4,25,-2],[18,-2,18,10,45,6],
      [25,14,16,6,0,5]],'#147f82',GOLD,2.5);
    g.restore();
  }
  path(g,[[0,-20],[19,0],[0,20],[-19,0]],INK,GOLD,2);
  pearl(g,0,0,8,'#5cedcc');
}
function glassLantern(g,t){
  g.translate(218+sin(t)*18,68+cos(2*t)*7);g.rotate(.12*sin(2*t));
  glow(g,0,0,92,'#ffab3a',.88+.1*sin(t*7),'rgba(255,171,58,0)');
  path(g,[[0,-43],[-11,-28],[-32,-22],[-20,-16],[20,-16],[32,-22],[11,-28]],
    grad(g,0,-42,0,-16,'#63ebd6','#103952'),GOLD,2);
  dot(g,0,-43,4,'#f85944',GOLD,2);
  path(g,[[-22,-18],[-30,0],[-19,23],[19,23],[30,0],[22,-18]],
    grad(g,-25,0,25,0,'#b92b3b','#ff6740','#ffc353','#ff6740','#b92b3b'),GOLD,2.2);
  for(const side of [-1,1]){
    path(g,[[side*10,-18],[side*19,0,side*10,22]],null,GOLD,2);
  }
  path(g,[[0,16],[-17,13,2,-2,-1,-13+sin(t*6)*3],[5,-5,17,10,0,16]],IVORY,GOLD);
  path(g,[[-21,22],[21,22],[15,29],[-15,29]],'#0d5463',GOLD,2);
  g.translate(0,29);g.rotate(.21*sin(t*2-.9));
  path(g,[[0,0],[-6,30],[0,26],[6,30]],'#ee5341',GOLD,1.7);
  dot(g,0,6,5,'#30c6ad',GOLD,2);
  star(g,-23,-45,8+sin(4*t)*3,IVORY);
}
function starCompass(g,t){
  g.translate(225+cos(t)*13,72+sin(1.6*t)*7);
  glow(g,0,0,86,'#72dcff',.82,'rgba(114,220,255,0)');
  dot(g,0,0,46,'rgba(13,34,67,.82)',GOLD,2.4);
  dot(g,0,0,35,null,'#7fd7e5',1.6);
  g.rotate(.43*t);
  for(let i=0;i<24;i++){
    g.rotate(TAU/24);
    if(i%3)path(g,[[0,-39],[0,-42]],null,IVORY,2);
    else{
      path(g,[[-6,-45],[0,-55],[6,-45],[0,-37]],'#156282',GOLD,1.7);
      dot(g,0,-45,2.6,IVORY);
    }
  }
  g.rotate(-1.1*t);
  for(let i=0;i<8;i++){
    g.rotate(TAU/8);
    const length=i%2?32:22;
    path(g,[[0,0],[-6,-8],[0,-length],[6,-8]],i%2?GOLD:'#66e5ea',IVORY,1.4);
    path(g,[[0,0],[-6,-8],[0,-length]],i%2?'#b96c2b':'#1a84b1');
  }
  pearl(g,0,0,7,'#48ecfa');
}
function lotusHalo(g,t){
  g.translate(360,200);
  glow(g,0,0,222,'#ffad3b',.49+.1*sin(t*2),'rgba(255,173,59,0)');
  dot(g,0,0,176,'rgba(111,56,29,.19)',GOLD,2.3);
  dot(g,0,0,170,null,IVORY,1.3);
  g.rotate(.12*t);
  const petal=grad(g,0,-162,0,-65,'rgba(255,244,160,.68)','rgba(255,145,39,.4)','rgba(221,65,13,0)');
  for(let i=0;i<12;i++){
    g.rotate(TAU/12);
    const y=-158+sin(t*2+i*Math.PI)*6;
    path(g,[[0,-50],[-38,-86,-35,-111,0,y],[35,-111,38,-86,0,-50]],petal,GOLD,2);
    path(g,[[0,-85],[-11,-113,0,y+15],[11,-113,0,-85]],null,IVORY,1.5);
    dot(g,0,-176,6,'#8c4818',GOLD,1.8);
    star(g,0,-176,12+3*sin(t*3+i),IVORY);
  }
  g.rotate(-.45*t);
  dot(g,0,0,124,null,GOLD,1.6);
  for(let i=0;i<8;i++){
    g.rotate(TAU/8);
    path(g,[[0,-135],[8,-124],[0,-113],[-8,-124]],'#9e481e',GOLD,2);
    dot(g,0,-124,4,IVORY);
  }
}
const relics=[null,moonPendant,cloudSash,glassLantern,starCompass,lotusHalo];

function spiritPose(g,x,y,angle,scale,energy){
  g.translate(x,y);
  g.globalAlpha*=1-energy*energy;
  if(angle)g.rotate(angle);
  g.scale(scale,scale);
  g.translate(-360,-200);
}

function drawScene(g,scene,time,burst=-1,touch=null){
  const r=scene.realm,c=inks[scene.practice],tier=scene.tier;
  const energy=burst>=0?Math.max(0,1-Math.abs(burst-.35)/.24):0;
  g.save();
  g.lineJoin='round';g.lineCap='round';
  drawLandscape(g,time,scene.home||0);
  if(scene.preview||burst>=0||!touch||touch.age<0||touch.age>=TOUCH_SECONDS)touch=null;
  // 兴起、追珠、归位共用缓入缓出曲线。长身的蛟龙保留两侧余量。
  const chase=touch?Math.pow(sin(Math.PI*touch.age/TOUCH_SECONDS),2):0;
  const dx=touch?(touch.x-360)/360:0,dy=touch?(touch.y-200)/200:0;
  const swim=scene.preview?time:swimTime(time,scene.trait);
  const x=360+sin(swim*.83)*18+dx*chase*(r===0?74:r<5?39:17);
  const y=200+cos(swim*1.51)*9+dy*chase*(r<5?22:36);
  const angle=touch?chase*(dy*.1-.055*sin(touch.age*8)):0;
  const scale=1-.12*energy-.06*chase;
  const power=scene.phase==='ready'||scene.phase==='max';
  glow(g,x,y,210,c[2],power ? .44 : .24);
  // 法宝与灵鱼同步追珠、突破，始终置于信物和鱼身后方，试戴时也可见。
  const relic=Number.isInteger(scene.relic)&&relics[scene.relic];
  if(relic){
    g.save();
    spiritPose(g,x,y,angle,scale,energy);
    relic(g,time);
    g.restore();
  }
  if(!scene.preview)keepsake(g,scene.charm,time);
  for(let i=0;i<30+tier*9;i++){
    const a=37*i+time*(.34+.025*(i%6));
    const rx=40+(i*71)%266,ry=58+(i*97)%94;
    const sx=x+rx*cos(a),sy=y+ry*sin(a);
    const size=1.9+sin(a*4)*1.3;
    if(i%6===0)star(g,sx,sy,size*2,GOLD);
    else dot(g,sx,sy,size*.6,i%2?c[3]:GOLD);
  }
  g.save();
  spiritPose(g,x,y,angle,scale,energy);
  const local=r<5?koi(g,r,c,swim,chase):dragon(g,r,c,swim,chase);
  g.restore();
  const mouth=project(x,y,local.x-360,local.y-200,angle,scale);
  if(!scene.preview&&burst<0&&scene.mood)moodMarks(g,scene.mood,mouth,time);
  if(touch)playWithPearl(g,touch,mouth,c);
  for(let i=0;i<tier;i++){
    const a=time*1.6+i*TAU/3;
    const sx=x+246*cos(a),sy=y+103*sin(a)+25*cos(a);
    glow(g,sx,sy,25,c[2],.9);star(g,sx,sy,10,IVORY);
  }
  if(burst>=0){
    glow(g,x,y,310,IVORY,.96*energy);
    const p=Math.max(0,(burst-.26)/.74);
    g.globalAlpha*=Math.min(1,p*6)*(1-p);
    for(let i=0;i<32;i++){
      const a=i*TAU/32+time*.22;
      const d=35+Math.sqrt(p)*(130+(i*53)%180);
      star(g,x+cos(a)*d,y+sin(a)*d*.69,(i%3+1)*4,i%2?IVORY:GOLD);
    }
    dot(g,x,y,18+p*303,null,IVORY,4);
    dot(g,x,y,12+p*293,null,GOLD,2);
  }
  g.restore();
}
module.exports={drawScene,colors,W,H,BURST_MS:2200,TOUCH_SECONDS};
