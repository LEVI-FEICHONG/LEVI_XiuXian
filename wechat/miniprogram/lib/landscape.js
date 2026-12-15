'use strict';

// 山脊和皴纹只生成一次，水面随时间变化。画布设计尺寸 720 × 400。
function ridge(points,seed) {
  const edge=[points[0],points[1]], light=[], shade=[];
  function noise(){
    seed=seed*16807%2147483647;
    return seed/2147483647;
  }
  for(let i=2;i<points.length;i+=2){
    const x=points[i-2],y=points[i-1],dx=points[i]-x,dy=points[i+1]-y;
    const count=Math.ceil((Math.abs(dx)+Math.abs(dy))/8);
    for(let n=1;n<count;n++){
      edge.push(x+dx*n/count+noise()*4-2,y+dy*n/count+noise()*6-3);
    }
    edge.push(x+dx,y+dy);
    if(y>215||Math.abs(dy)<8)continue;
    const side=x<526?1:-1;
    const face=dy*side>0?light:shade;
    for(let j=0;j<(Math.abs(dy)>26?2:1);j++){
      const t=.09+noise()*.6, a=x+t*dx,b=y+t*dy;
      const length=14+noise()*54, lean=side*length*(.16+noise()*.24);
      face.push([a,b+3,a+side*(2+noise()*7),b+11,a-lean*.42,b+length*.55,
        a-lean*.35+side*2,b+length*.53,a-lean,b+length,a-lean*.49,b+length*.57,
        a-lean*.75,b+length*.67,a-lean*.17,b+length*.21]);
    }
  }
  edge.push(720,284,0,284);
  return {edge,light,shade};
}

const distant=ridge([0,112,61,84,82,95,104,82,132,118,152,141,167,125,180,135,200,119,212,96,222,94,228,111,239,117,258,153,276,163,298,185,321,171,348,196,378,176,385,158,399,170,420,144,437,142,447,160,467,170,494,137,504,132,518,143,531,133,549,142,562,116,585,99,593,103,600,91,625,86,651,44,671,36,694,71,720,49],17);
const middle=ridge([0,63,20,52,33,77,54,82,66,102,76,109,88,137,113,154,128,151,148,172,164,171,187,199,202,186,227,194,238,176,246,165,263,187,275,193,291,224,342,229,399,209,428,212,455,202,468,179,489,173,517,206,537,174,550,184,574,144,590,158,604,147,628,101,636,95,649,114,666,84,686,93,713,69,720,79],43);
const near=ridge([0,102,21,127,50,135,64,163,91,170,112,164,134,166,152,173,156,190,167,195,176,221,203,219,225,240,246,238,284,254,302,249,367,269,437,240,481,246,492,229,533,222,560,198,586,202,613,188,626,164,637,161,653,143,667,152,682,117,699,92,720,83],89);

function path(g,p){
  g.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
  g.closePath();
}

function wash(g,top,bottom,a,b){
  const paint=g.createLinearGradient(0,top,0,bottom);
  paint.addColorStop(0,a);
  paint.addColorStop(1,b);
  return paint;
}

function paintRange(g,layer,top,bottom){
  g.beginPath();
  path(g,layer.edge);
  g.fillStyle=wash(g,100,282,top,bottom);
  g.fill();
  g.beginPath();
  for(const p of layer.light)path(g,p);
  g.fillStyle='rgba(124,211,200,.076)';
  g.fill();
  g.beginPath();
  for(const p of layer.shade)path(g,p);
  g.fillStyle='rgba(3,16,37,.16)';
  g.fill();
}

function moon(g){
  const halo=g.createRadialGradient(526,78,40,526,78,157);
  halo.addColorStop(0,'rgba(255,225,160,.42)');
  halo.addColorStop(.4,'rgba(147,212,199,.15)');
  halo.addColorStop(1,'rgba(96,183,195,0)');
  g.fillStyle=halo;
  g.fillRect(368,0,316,236);
  g.beginPath();
  g.arc(526,78,41,0,Math.PI*2);
  g.fillStyle=wash(g,36,120,'#fff4cf','#cdcba7');
  g.fill();
  g.beginPath();
  g.moveTo(496,54);
  g.bezierCurveTo(506,41,531,31,549,46);
  g.bezierCurveTo(540,43,537,56,528,50);
  g.bezierCurveTo(519,46,511,61,496,54);
  g.moveTo(557,56);
  g.bezierCurveTo(571,70,564,95,549,107);
  g.bezierCurveTo(550,99,531,102,537,88);
  g.bezierCurveTo(554,92,539,70,557,56);
  g.fillStyle='rgba(187,148,94,.13)';
  g.fill();
  g.beginPath();
  g.arc(526,78,45,0,Math.PI*1.9);
  g.lineWidth=.6;
  g.strokeStyle='rgba(248,240,187,.2)';
  g.stroke();
}

// 云脚用细长的弧线收尖。
function mist(g,x,y,w,h,color){
  g.beginPath();
  g.moveTo(x,y);
  g.bezierCurveTo(x+w*.2,y-h*.19,x+w*.26,y-h*.85,x+w*.39,y-h*.67);
  g.bezierCurveTo(x+w*.44,y-h*1.2,x+w*.56,y-h*.82,x+w*.6,y-h*.57);
  g.bezierCurveTo(x+w*.66,y-h*.61,x+w*.75,y+h*.12,x+w,y);
  g.bezierCurveTo(x+w*.76,y+h*.37,x+w*.38,y-h*.61,x,y);
  g.moveTo(x+w*.22,y+h*.08);
  g.quadraticCurveTo(x+w*.41,y-h*.25,x+w*.8,y+h*.28);
  g.quadraticCurveTo(x+w*.43,y+h*.12,x+w*.22,y+h*.08);
  g.fillStyle=color;
  g.fill();
}

function tower(g){
  g.save();
  g.translate(119,163);
  g.fillStyle='#092231';
  g.fillRect(-13,-3,26,8);
  g.fillRect(-.8,-61,1.6,15);
  for(let i=0;i<4;i++){
    const y=-i*12-7,w=21-i*2.6;
    g.fillStyle='#092231';
    g.fillRect(-w*.49,y-4,w*.98,12);
    g.beginPath();
    g.moveTo(-w,y-5);
    g.quadraticCurveTo(-w*.77,y-1,0,y-(i===3?12:8));
    g.quadraticCurveTo(w*.77,y-1,w,y-5);
    g.quadraticCurveTo(w*.85,y+2,0,y);
    g.quadraticCurveTo(-w*.85,y+2,-w,y-5);
    g.fill();
    g.fillStyle='#bc9d63';
    for(let j=-1;j<=1;j++)g.fillRect(w*j*.29-1.2,y+1.8,2.4,4);
  }
  g.restore();
}

// 用同一条路径画一组松林，避免逐棵提交画笔。
function pine(g,x,y,h){
  g.moveTo(x,y-h);
  g.lineTo(x+2,y);
  g.lineTo(x-2,y);
  g.closePath();
  for(let n=0;n<3;n++){
    const w=h*(.14+.06*n), top=y-h*(1-.22*n);
    g.moveTo(x,top);
    g.lineTo(x+w,top+h*.35);
    g.lineTo(x,top+h*.27);
    g.lineTo(x-w,top+h*.35);
    g.closePath();
  }
}

function foothills(g,color='#0c2434'){
  g.fillStyle=color;
  g.beginPath();
  g.moveTo(0,238);
  g.bezierCurveTo(116,233,92,254,160,261);
  g.bezierCurveTo(183,265,235,254,274,280);
  g.lineTo(0,280);
  g.moveTo(720,204);
  g.bezierCurveTo(654,206,640,245,612,249);
  g.bezierCurveTo(592,253,568,258,556,280);
  g.lineTo(720,280);
  g.fill();
  g.beginPath();
  for(let i=0;i<11;i++){
    pine(g,32+i*9,245+i*1.6,17+Math.sin(i*8)*13);
    pine(g,615+i*7,258-i*3,19+Math.cos(i*8)*14);
  }
  g.fill();
}

function lake(g,time,top='#194657',bottom='#041328',glint='rgba(250,216,145,.36)'){
  g.fillStyle=wash(g,280,400,top,bottom);
  g.fillRect(0,280,720,120);
  g.beginPath();
  g.moveTo(0,280);
  g.lineTo(275,280);
  g.bezierCurveTo(186,298,140,277,0,325);
  g.moveTo(720,280);
  g.lineTo(555,280);
  g.bezierCurveTo(600,302,640,301,720,345);
  g.fillStyle=wash(g,280,317,'rgba(5,19,38,.52)','rgba(6,28,40,0)');
  g.fill();
  g.save();
  g.translate(526,280);
  g.scale(.52,1);
  const glow=g.createRadialGradient(0,0,2,0,0,101);
  glow.addColorStop(0,'rgba(182,205,166,.12)');
  glow.addColorStop(1,'rgba(163,182,165,0)');
  g.fillStyle=glow;
  g.fillRect(-101,0,202,101);
  g.restore();
  for(let i=0;i<64;i++){
    const y=(i*37)%116;
    const x=(i*173)%720+Math.sin(time*.7+i)*7;
    const width=5+((i*31)%62);
    g.fillStyle=i%4?'rgba(100,201,202,.16)':'rgba(0,11,28,.24)';
    g.fillRect(x,281+y,width,.6+y*.007);
  }
  g.beginPath();
  for(let i=0;i<31;i++){
    const phase=time*1.1+i*3.6, y=i*i*.099;
    const x=526+Math.sin(phase)*8+Math.cos(i*5)*(.15*y+9);
    const w=8+Math.sin(phase*.5+2)*6+Math.cos(i*8)*3+y*.19;
    g.moveTo(x-w,280+y);
    g.quadraticCurveTo(x,281+y+y*.025,x+w,280+y);
  }
  g.fillStyle=glint;
  g.fill();
}

function lotus(g,x,y,scale){
  g.save();
  g.translate(x,y);
  g.scale(scale,scale);
  g.beginPath();
  g.moveTo(-1,2);
  g.quadraticCurveTo(-4,23,-9,47);
  g.strokeStyle='#0a2530';
  g.lineWidth=2;
  g.stroke();
  g.fillStyle='#15434a';
  g.beginPath();
  g.moveTo(-37,23);
  g.bezierCurveTo(-35,15,-8,13,5,18);
  g.quadraticCurveTo(23,20,33,19);
  g.quadraticCurveTo(25,25,-6,21);
  g.lineTo(1,24);
  g.quadraticCurveTo(-20,27,-37,23);
  g.fill();
  g.fillStyle=wash(g,-20,1,'#cea990','#5f4963');
  for(let i=-2;i<=2;i++){
    g.save();
    g.rotate(.51*i);
    g.beginPath();
    g.moveTo(0,1);
    g.quadraticCurveTo(-11,-8,0,-20);
    g.quadraticCurveTo(10,-10,0,1);
    g.fill();
    g.restore();
  }
  g.restore();
}

function shore(g,color='#041423'){
  g.fillStyle=color;
  g.beginPath();
  g.moveTo(0,346);
  g.bezierCurveTo(47,361,123,381,230,400);
  g.lineTo(0,400);
  g.moveTo(720,334);
  g.bezierCurveTo(678,361,633,385,562,400);
  g.lineTo(720,400);
  g.fill();
  g.beginPath();
  for(let i=0;i<42;i++){
    const s=i%2?1:-1, d=(i*41)%145, x=s===1?d:720-d;
    const y=354+d*.27,h=(163-d)*(.12+.31*Math.pow(Math.sin(i*7),2));
    const lean=s*Math.sin(i*5)*h*.57;
    g.moveTo(x-3,y+8);
    g.quadraticCurveTo(x,y-h*.7,x+lean,y-h);
    g.quadraticCurveTo(x+5,y-h*.68,x+4,y+8);
  }
  g.fill();
}

const spring={
  sky:['#75b6be','#fff6cd'],far:['#c6cfa9','#ffe7cb'],mid:['#79aa94','#c0ddd0'],
  near:['#31726d','#68a090'],trees:'#285553',water:['#9ed4bf','#256869','#fff2cf'],
  bank:'#173e44',mist:'rgba(255,249,217,.6)'
};
const autumn={
  sky:['#db5948','#ffd581'],far:['#ed9a5c','#ffc578'],mid:['#b85e44','#f09b5b'],
  near:['#7d3d37','#ae5849'],trees:'#58283a',water:['#f49b5d','#63253b','#ffe293'],
  bank:'#331b2a',mist:'rgba(255,207,126,.55)'
};
const winter={
  sky:['#0d1741','#669fc7'],far:['#92bce4','#c2dcf4'],mid:['#527cb3','#9ab9dd'],
  near:['#284979','#446892'],trees:'#172f54',water:['#6495c3','#0b1f40','#c1edff'],
  bank:'#0b1a39',mist:'rgba(206,235,255,.35)'
};

function sun(g,fall){
  const radius=fall?57:33;
  const halo=g.createRadialGradient(526,87,radius,526,87,169);
  halo.addColorStop(0,'rgba(255,236,172,.88)');
  halo.addColorStop(1,'rgba(255,215,156,0)');
  g.fillStyle=halo;
  g.fillRect(356,0,340,256);
  g.beginPath();
  g.arc(526,87,radius,0,2*Math.PI);
  g.fillStyle=wash(g,32,143,'#fffde8',fall?'#ffca67':'#ffdfba');
  g.fill();
}

// 花瓣与枫叶用局部坐标描绘，枝头和飘落的叶片共用轮廓。
function bloom(g,fall){
  g.beginPath();
  if(fall){
    path(g,[-1,11,-1,4,-9,5,-6,1,-14,-5,-5,-4,-9,-12,-2,-7,0,-18,
      3,-6,10,-12,7,-4,15,-5,7,1,10,5,1,4,1,11]);
  }else{
    for(let i=0;i<5;i++){
      g.moveTo(0,0);
      g.bezierCurveTo(-10,-3,-7,-16,0,-12);
      g.bezierCurveTo(6,-16,10,-4,0,0);
      g.rotate(Math.PI*2/5);
    }
  }
  g.fill();
  g.fillStyle=fall?'#ffbb5c':'#d86273';
  if(fall)g.fillRect(-.55,-10,1.1,15);
  else{
    g.beginPath();g.arc(0,0,3,0,2*Math.PI);g.fill();
    g.fillStyle='#ffefad';g.fillRect(-1.5,-2,2,2);
  }
}

function branch(g,fall){
  const colors=fall?['#a42f23','#cf3825','#f46827','#ff9c38']:['#ff93a1','#ffd8cc','#fff3e5','#ffb7b9'];
  g.save();
  if(fall){g.translate(720,0);g.scale(-1,1);}
  g.fillStyle=fall?'#421c26':'#613741';
  g.beginPath();
  path(g,[0,38,36,50,89,42,112,48,145,27,178,16,144,33,119,51,158,58,
    198,48,162,62,208,80,243,79,210,84,174,72,148,65,108,59,91,54,
    69,56,96,83,142,94,165,115,139,98,96,89,81,114,57,125,76,111,91,86,
    52,60,27,69,0,65]);
  path(g,[0,108,37,88,61,88,99,61,67,93,32,96,0,124]);
  g.fill();
  const clusters=[[15,47],[41,87],[79,47],[119,32],[158,22],[168,56],[218,76],
    [146,99],[70,119],[12,126]];
  clusters.forEach(([x,y],i)=>{
    for(let j=0;j<5;j++){
      const a=i*13+j*2.4,r=j*5,s=(fall ? .64 : .85)+.4*Math.sin(i*7+j*11);
      g.save();g.translate(x+r*Math.cos(a),y+r*Math.sin(a));g.rotate(a);
      g.scale(s,s);g.fillStyle=colors[(i+j)%4];bloom(g,fall);g.restore();
    }
  });
  g.restore();
}

function drift(g,time,home){
  for(let i=0;i<(home===3?92:25);i++){
    const speed=13+(i*17)%28;
    const y=(i*139+time*speed)%444-22;
    const x=((i*311+time*(home===2?-7:9)+Math.sin(time+i)*19)%780+780)%780-30;
    if(home===3){
      // 同一层的雪花共用路径。
      if(i===0||i===60)g.beginPath();
      const r=.7+(i%5)*.42;
      g.moveTo(x+r,y);g.arc(x,y,r,0,Math.PI*2);
      if(i===59||i===91){
        g.fillStyle=i===59?'rgba(228,247,255,.55)':'#f6fbff';
        g.fill();
      }
      continue;
    }
    g.save();g.translate(x,y);
    g.rotate(i+time*1.4);
    g.scale(.36+.32*Math.cos(i+time*2),.35+.1*(i%4));
    if(home===2){
      g.fillStyle=i%2?'#f0541e':'#ffa034';bloom(g,true);
    }else{
      g.fillStyle=i%2?'#ffa7b8':'#ffded8';
      g.beginPath();g.moveTo(-8,0);
      g.bezierCurveTo(-3,-9,12,-3,11,0);g.bezierCurveTo(8,4,-1,10,-8,0);g.fill();
    }
    g.restore();
  }
}

function ferry(g,time){
  g.save();
  g.translate(132+Math.sin(time*.3)*12,328+Math.cos(time*2)*1.6);
  g.fillStyle='rgba(58,17,38,.38)';
  for(let i=0;i<6;i++)g.fillRect(-50+Math.sin(i+time)*7+i*6,10+i*4,95-i*11,3-i*.3);
  g.fillStyle='#3d2132';
  g.beginPath();
  g.moveTo(-65,-8);g.quadraticCurveTo(-15,2,67,-7);g.lineTo(48,9);g.lineTo(-50,9);g.closePath();
  g.moveTo(-33,-3);g.quadraticCurveTo(-29,-36,-18,-34);g.lineTo(14,-34);
  g.quadraticCurveTo(28,-35,31,-3);g.closePath();g.fill();
  g.fillStyle='#f6a059';
  for(let i=0;i<4;i++)g.fillRect(-20+i*9,-22,6,12);
  g.fillStyle='#522439';g.fillRect(43,-37,2,34);g.fillRect(43,-37,15,2);
  g.fillStyle='#ffe692';g.fillRect(50,-32,7,11);
  g.restore();
}

const summits=ridge([0,215,151,131,213,118,271,62,284,71,323,19,361,58,371,52,
  431,125,486,149,578,176,720,214],23);
function snowyPeaks(g){
  paintRange(g,summits,'#6698c8','#cadff3');
  g.fillStyle='#e2f2ff';
  g.beginPath();
  path(g,[217,115,271,62,284,71,323,19,361,58,371,52,431,125,371,89,361,108,317,75,288,108,279,86]);
  path(g,[568,103,600,91,625,86,651,44,671,36,694,71,720,49,720,73,686,98,668,68,647,88,639,79,624,107]);
  g.fill();
  g.fillStyle='#81aada';
  g.beginPath();
  path(g,[323,19,361,58,371,52,431,125,388,103,397,127,356,87,360,109,335,66,337,83,322,57,313,72]);
  path(g,[671,36,694,71,687,97,676,63,669,74]);
  g.fill();
}

function snowyPines(g){
  for(let i=0;i<5;i++){
    const x=607+i*25,y=399-i*5,h=[54,89,70,132,82][i];
    g.fillStyle='#102742';
    g.beginPath();pine(g,x,y,h);g.fill();
    g.fillStyle='#749dbe';
    g.beginPath();
    for(let n=0;n<3;n++){
      const top=y-h*(1-.22*n),w=h*(.14+.06*n);
      g.moveTo(x-w,top+h*.35);g.lineTo(x,top);
      g.lineTo(x+w,top+h*.35);g.lineTo(x,top+h*.18);g.closePath();
    }
    g.fill();
  }
}

function geese(g,time){
  g.strokeStyle='#713332';
  g.lineWidth=2;
  g.beginPath();
  for(let i=-2;i<=2;i++){
    const x=201-Math.abs(i)*35+Math.sin(time*.3)*11;
    const y=63+i*13+Math.cos(i+time*.8)*4;
    const tip=y+Math.sin(3*time+i)*5;
    g.moveTo(x-11,tip);g.quadraticCurveTo(x-5,y-5,x,y);
    g.quadraticCurveTo(x+5,y-6,x+11,tip);
  }
  g.stroke();
}

function season(g,time,home){
  const colors=home===1?spring:home===2?autumn:winter;
  g.fillStyle=wash(g,0,200,...colors.sky);
  g.fillRect(0,0,720,400);
  if(home===3){
    g.fillStyle='#ffebc4';
    for(let i=0;i<45;i++)g.fillRect((i*257)%720,(i*181)%120,1.8,1.8);
    moon(g);
  }else sun(g,home===2);
  mist(g,343,74,199,12,colors.mist);
  mist(g,485,105,232,14,colors.mist);
  paintRange(g,distant,...colors.far);
  if(home===3)snowyPeaks(g);
  mist(g,23,103,247,12,colors.mist);
  mist(g,281,127,227,9,colors.mist);
  paintRange(g,middle,...colors.mid);
  mist(g,31,166,241,18,colors.mist);
  mist(g,472,191,271,12,colors.mist);
  paintRange(g,near,...colors.near);
  if(home===3)tower(g);
  foothills(g,colors.trees);
  lake(g,time,...colors.water);
  if(home===2){ferry(g,time);geese(g,time);}
  if(home===3)snowyPines(g);
  if(home!==3)branch(g,home===2);
  shore(g,colors.bank);
  drift(g,time,home);
}

function drawLandscape(ctx,time,home=0){
  const g=ctx;
  g.save();
  if(home===1||home===2||home===3){
    season(g,time,home);
    g.beginPath();
    g.restore();
    return;
  }
  g.fillStyle=wash(g,0,208,'#07182e','#29616d');
  g.fillRect(0,0,720,400);
  moon(g);
  mist(g,334,72,168,6,'rgba(159,189,186,.19)');
  mist(g,441,109,235,11,'rgba(70,117,128,.74)');
  mist(g,396,114,198,5,'rgba(159,190,176,.48)');
  mist(g,515,94,199,8,'rgba(152,171,163,.28)');
  mist(g,57,65,187,9,'rgba(130,181,187,.14)');
  mist(g,139,77,199,4,'rgba(130,181,187,.12)');
  paintRange(g,distant,'#154052','#295763');
  g.fillStyle=wash(g,105,185,'rgba(1,12,32,0)','rgba(4,18,40,.19)');
  g.fillRect(0,105,720,175);
  paintRange(g,middle,'#0d2e41','#214651');
  mist(g,-20,163,270,12,'rgba(102,201,194,.13)');
  mist(g,433,207,285,7,'rgba(102,201,194,.12)');
  paintRange(g,near,'#071e31','#0b293c');
  tower(g);
  g.fillStyle='#082031';
  g.beginPath();
  for(let i=0;i<6;i++){
    pine(g,67+i*5,172,17+Math.sin(i*21)*10);
    pine(g,134+i*4,175,11+Math.sin(i*7)*7);
    pine(g,675+i*6,148-i*6,25+Math.sin(i*8)*16);
  }
  g.fill();
  mist(g,-42,207,237,18,'rgba(90,170,177,.1)');
  mist(g,490,226,237,11,'rgba(90,170,177,.1)');
  const veil=wash(g,220,280,'rgba(83,163,165,0)','rgba(83,163,165,.23)');
  g.fillStyle=veil;
  g.fillRect(0,220,720,60);
  foothills(g);
  lake(g,time);
  lotus(g,104,353,.98);
  lotus(g,142,364,.56);
  shore(g);
  g.beginPath();
  g.restore();
}

module.exports={drawLandscape};
