'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {drawLandscape}=require('../miniprogram/lib/landscape');

// 用路径和颜色分别检查轮廓、动态细节和配色。
function frame(home,time){
  const shape=[],colors=[];
  let depth=0;
  const g=new Proxy({},{
    set(o,k,v){
      if(k==='fillStyle'&&typeof v==='string')colors.push(v);
      return true;
    },
    get(o,k){
      return (...args)=>{
        if(k==='save')depth++;
        if(k==='restore')assert.ok(--depth>=0);
        assert.ok(args.every(Number.isFinite),k);
        shape.push([k,...args]);
        if(k.endsWith('Gradient'))return {addColorStop:(t,c)=>colors.push(c)};
      };
    }
  });
  drawLandscape(g,time,home);
  assert.equal(depth,0);
  return {shape:JSON.stringify(shape),colors:JSON.stringify(colors)};
}

test('missing or unrecognized homes keep the moonlit pond',()=>{
  const original=frame(0,1);
  for(const home of [undefined,null,-1,4,'1'])assert.ok(frame(home,1).shape===original.shape);
});

test('each abode has a distinct silhouette and palette, with repeatable animation',()=>{
  const scenes=[0,1,2,3].map(home=>frame(home,0));
  assert.equal(new Set(scenes.map(s=>s.shape)).size,4);
  assert.equal(new Set(scenes.map(s=>s.colors)).size,4);
  scenes.forEach((s,i)=>{
    assert.ok(frame(i,1.7).shape!==s.shape);
    assert.ok(frame(i,0).shape===s.shape);
  });
});
