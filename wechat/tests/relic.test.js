'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {drawScene}=require('../miniprogram/lib/art');

// 保留绘制次序，核对法宝前后的原有图层和画布状态。
function frame(relic,{realm=0,preview=false,time=1,burst=-1,touch=null}={}){
  const scene={realm,practice:realm%5,tier:2,home:realm%4,charm:realm,mood:'glad',preview,relic};
  const ops=[],stack=[];
  const record=(name,...args)=>{
    for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),name);
    ops.push(JSON.stringify([name,...args]));
  };
  const ctx=new Proxy({globalAlpha:1},{
    get(obj,key){
      if(key in obj)return obj[key];
      return (...args)=>{
        record(key,...args);
        if(key==='save')stack.push(obj.globalAlpha);
        if(key==='restore'){
          assert.ok(stack.length);
          obj.globalAlpha=stack.pop();
        }
        if(key.endsWith('Gradient'))return {addColorStop:(...values)=>record('stop',...values)};
      };
    },
    set(obj,key,val){record(key,val);obj[key]=val;return true;}
  });
  drawScene(ctx,Object.freeze(scene),time,burst,touch);
  assert.equal(stack.length,0);
  assert.equal(ctx.globalAlpha,1);
  return ops;
}

// 每件法宝只应增加一组独立绘制，不能覆盖后续的鱼、心情、追珠或突破。
function addition(id,opts){
  const base=frame(0,opts),item=frame(id,opts);
  assert.ok(item.length>base.length);
  const first=base.findIndex((cmd,i)=>cmd!==item[i]);
  assert.ok(first>0);
  const start=item.lastIndexOf('["save"]',first);
  assert.ok(start>=0);
  const extra=item.splice(start,item.length-base.length);
  assert.deepEqual(item,base);
  assert.equal(extra.at(-1),'["restore"]');
  // 共享鱼身位姿，但法宝需要有自己的动画。
  const poseEnd=extra.indexOf('["translate",-360,-200]')+1;
  assert.ok(poseEnd>0);
  assert.ok(base.slice(start).join('\n').includes(extra.slice(0,poseEnd).join('\n')));
  return extra.slice(poseEnd,-1).join('\n');
}

test('empty, unknown or malformed relic ids leave the original frame intact',()=>{
  const base=frame(undefined);
  for(const id of [0,null,'1',false,1.5,-1,6,NaN])assert.deepEqual(frame(id),base);
});

test('all five animated relics are visible on both live fish and shop previews',()=>{
  for(const realm of [0,4,5,7]){
    const items=new Set();
    for(let id=1;id<=5;id++){
      const actual=addition(id,{realm});
      items.add(actual);
      assert.equal(addition(id,{realm,preview:true}),actual);
      assert.notEqual(addition(id,{realm,time:2}),actual);
    }
    assert.equal(items.size,5);
  }
});

test('relics keep chase, burst and preview interactions independent',()=>{
  const touch=Object.freeze({x:45,y:28,age:1.1});
  for(let id=1;id<=5;id++){
    const realm=id+1;
    addition(id,{realm,touch});
    addition(id,{realm,touch,burst:.35});
    assert.deepEqual(frame(id,{realm,touch,preview:true}),frame(id,{realm,preview:true}));
    assert.deepEqual(frame(id,{realm,touch,burst:.4}),frame(id,{realm,burst:.4}));
  }
});
