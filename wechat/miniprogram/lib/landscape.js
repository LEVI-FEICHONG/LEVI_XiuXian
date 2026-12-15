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

function foothills(g){
  g.fillStyle='#0c2434';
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

function lake(g,time){
  g.fillStyle=wash(g,280,400,'#194657','#041328');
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
  g.fillStyle='rgba(250,216,145,.36)';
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

function shore(g){
  g.fillStyle='#041423';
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

function drawLandscape(ctx,time){
  const g=ctx;
  g.save();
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
