'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createHash} = require('node:crypto');
const {drawScene} = require('../miniprogram/lib/art');

// Exercise the real drawing code without a native canvas dependency in CI.
function frame(realm, practice=1, tier=0, time=1, burst=-1, touch=null, preview=false, companion={}) {
  const hash=createHash('sha256');
  let depth=0;
  const record=(key,...args)=>{
    for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),key);
    hash.update(JSON.stringify([key,...args]));
  };
  const ctx=new Proxy({globalAlpha:1},{
    get(target,key){
      if(key in target)return target[key];
      return (...args)=>{
        if(key==='save')depth++;
        if(key==='restore')assert.ok(--depth>=0);
        record(key,...args);
        if(key.endsWith('Gradient'))return {addColorStop:(...values)=>record('stop',...values)};
      };
    },
    set(target,key,value){record(key,value);target[key]=value;return true;}
  });
  drawScene(ctx,Object.freeze({realm,practice,tier,phase:realm===7?'max':'progress',preview,...companion}),time,burst,touch);
  assert.equal(depth,0);
  return hash.digest('hex');
}

test('eight forms have different drawings even with identical practice and mastery',()=>{
  assert.equal(new Set(Array.from({length:8},(_,i)=>frame(i))).size,8);
});

test('both koi and dragons react to all five practices, mastery, motion and breakthrough',()=>{
  for(const r of [0,4,5,7]){
    assert.equal(new Set([0,1,2,3,4].map(p=>frame(r,p))).size,5);
    assert.equal(new Set([0,1,2,3].map(t=>frame(r,1,t))).size,4);
    assert.notEqual(frame(r),frame(r,1,0,1.5));
    assert.notEqual(frame(r),frame(r,1,0,1,0.4));
  }
});

test('each form reacts to the tap position and settles back into the original swim',()=>{
  for(let r=0;r<8;r++){
    const still=frame(r);
    const react=(age,x=20,y=15)=>frame(r,1,0,1,-1,Object.freeze({age,x,y}));
    assert.notEqual(react(.45),react(.45,715,380));
    assert.notEqual(react(1.65),still);
    assert.equal(react(2.5),still);
  }
  const tap={x:90,y:200,age:.35};
  assert.equal(frame(0,1,0,1,-1,tap,true),frame(0));
  assert.equal(frame(7,1,0,1,.6,tap),frame(7,1,0,1,.6));
});

test('live koi and dragons show distinct temperaments, moods and encounter keepsakes',()=>{
  for(const r of [0,7]){
    const paint=extra=>frame(r,1,0,1,-1,null,false,extra);
    assert.equal(new Set([0,1,2,3,4].map(trait=>paint({trait}))).size,5);
    assert.equal(new Set(['calm','glad','excited','proud'].map(mood=>paint({mood}))).size,4);
    assert.equal(new Set(Array.from({length:9},(_,i)=>paint({charm:i-1}))).size,9);
    for(const charm of [-1,8,null,'1'])assert.equal(paint({charm}),frame(r));
  }
});

test('companion effects stay out of previews and respect the tap and breakthrough timing',()=>{
  const tap={x:705,y:8,age:1.1};
  for(let r=0;r<8;r++){
    const extra={trait:r%5,mood:'excited',charm:r};
    assert.equal(frame(r,1,0,1,-1,tap,true,extra),frame(r));
    const render=(burst,touch)=>frame(r,1,0,1,burst,touch,false,extra);
    assert.notEqual(render(-1,tap),render(-1,null));
    assert.equal(render(-1,{...tap,age:2.3}),render(-1,null));
    assert.equal(render(.35,tap),render(.35,null));
  }
});
