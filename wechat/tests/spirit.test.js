'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const original = {id:'fish-a', realm:0, practice:1, tier:0, phase:'progress', preview:false, burstId:0};

function mount(t, initial=original) {
  const renders = [], pending = [], taps = [], frames = new Map();
  let definition, now=0, id=0, updates=0, broken=false;
  t.mock.method(Date, 'now', () => now);
  global.wx = {getWindowInfo:() => ({pixelRatio:3})};
  global.Component = config => { definition=config; };
  const source = require.resolve('../miniprogram/components/spirit/index');
  const load = Module._load;
  const art = {
    ...require('../miniprogram/lib/art'),
    drawScene(ctx, scene, time, burst, touch) {
      if (broken) throw Error('unavailable');
      renders.push({scene, time, burst, touch, scale:ctx.transform});
    }
  };
  Module._load = function(name, ...args) {
    return name==='../../lib/art' ? art : load.call(this, name, ...args);
  };
  try { require(source); } finally { Module._load=load; }
  t.after(() => {
    delete require.cache[source];
    delete global.Component;
    delete global.wx;
  });

  const ctx = {scale(x,y) { this.transform=[x,y]; }, save() {}, restore() {}};
  const node = {
    getContext:() => ctx,
    requestAnimationFrame(fn) { frames.set(id,fn); return id++; },
    cancelAnimationFrame(handle) { frames.delete(handle); }
  };
  const host = {
    ...definition.methods,
    data:{...definition.data, scene:initial},
    createSelectorQuery() {
      let queue=pending;
      return {
        select() {return this;}, fields() {return this;},
        boundingClientRect() {queue=taps;return this;},
        selectViewport() {return this;}, scrollOffset() {return this;},
        exec(fn) {queue.push(fn);}
      };
    },
    setData(changes) { updates++; Object.assign(this.data,changes); }
  };
  const api = {
    node, renders, frames, pending, taps,
    tap(e) {host.tapWater(e);},
    get unavailable() { return host.data.unavailable; },
    get updates() { return updates; },
    failDraw() { broken=true; },
    event(name) { (definition.lifetimes[name] || definition.pageLifetimes[name]).call(host); },
    change(scene) {
      host.data.scene=scene;
      definition.observers.scene.call(host,scene);
    },
    connect(width=360, height=200) { pending.shift()([{node,width,height}]); },
    advance(ms) {
      now+=ms;
      for (const [id,fn] of Array.from(frames)) {
        frames.delete(id);
        fn(now);
      }
    }
  };
  api.change(initial);
  api.event('show');
  api.event('ready');
  return api;
}

test('canvas scales for the display and limits a 60 Hz loop without page data writes', t => {
  const c=mount(t);
  c.connect();
  assert.deepEqual([c.node.width,c.node.height],[1080,600]);
  const initial=c.updates;
  for (let i=0;i<60;i++) c.advance(1000/60);
  assert.ok(c.renders.length>=23 && c.renders.length<=25);
  assert.deepEqual(c.renders[0].scale,[1.5,1.5]);
  assert.ok(c.renders.at(-1).time>=0.94 && c.renders.at(-1).time<=1.01);
  assert.equal(c.updates,initial);
  assert.equal(c.frames.size,1);
});

test('a confirmed ascent changes form during a single burst, unaffected by same-realm updates', t => {
  const c=mount(t,{...original,phase:'ready'});
  c.connect();
  c.advance(100);
  assert.equal(c.renders.at(-1).burst,-1);
  const next={...original,realm:1,burstId:1};
  c.change(next);
  c.advance(220);
  assert.equal(c.renders.at(-1).scene.realm,0);
  assert.equal(c.renders.at(-1).burst,0.1);
  c.change({...next,tier:1});
  c.advance(880);
  assert.equal(c.renders.at(-1).scene.realm,1);
  assert.equal(c.renders.at(-1).burst,0.5);
  assert.equal(c.renders.at(-1).scene.tier,1);
  c.advance(1100);
  assert.equal(c.renders.at(-1).burst,-1);
  assert.equal(c.frames.size,1);
});

test('preview, cloud refresh, changing practice and switching profiles never grant a burst', t => {
  const c=mount(t,{...original,realm:3});
  c.connect();
  for (const scene of [
    {...original,realm:4}, {...original,realm:5,preview:true,burstId:1},
    {...original,realm:6,burstId:2}, {...original,realm:6,practice:4,tier:3,burstId:2},
    {...original,realm:7,id:'other',burstId:3}
  ]) {
    c.change(scene);
    c.advance(100);
    assert.deepEqual(c.renders.at(-1).scene,scene);
    assert.equal(c.renders.at(-1).burst,-1);
  }
});

test('resizing and hiding cancel stale callbacks, and detaching cannot restart the loop', t => {
  const c=mount(t);
  c.connect();
  const delayed=Array.from(c.frames.values())[0];
  c.event('resize');
  assert.equal(c.frames.size,0);
  c.event('hide');
  c.change({...original,realm:1,burstId:1});
  c.connect(540,300);
  delayed(50);
  assert.equal(c.frames.size,0);
  c.event('show');
  c.connect(540,300);
  c.advance(100);
  assert.deepEqual(c.renders.at(-1).scale,[2.25,2.25]);
  assert.equal(c.renders.at(-1).burst,-1);
  c.event('hide');
  assert.equal(c.frames.size,0);
  c.event('show');
  c.event('detached');
  c.connect();
  assert.equal(c.frames.size,0);
});

test('an unavailable canvas or a failed render leaves a static fallback and no running loop', t => {
  const c=mount(t);
  c.pending.shift()([]);
  assert.equal(c.unavailable,true);
  c.event('resize');
  c.connect();
  c.advance(50);
  assert.equal(c.unavailable,false);
  c.failDraw();
  c.advance(50);
  assert.equal(c.unavailable,true);
  assert.equal(c.frames.size,0);
});

test('a late profile starts one loop and keeps its previous form when the input is updated in place', t => {
  const c=mount(t,null);
  assert.equal(c.pending.length,0);
  const scene={...original};
  c.change(scene);
  c.connect();
  c.advance(100);
  Object.assign(scene,{realm:1,burstId:1});
  c.change(scene);
  c.advance(220);
  assert.equal(c.renders.at(-1).scene.realm,0);
  assert.equal(c.renders.at(-1).burst,0.1);
  c.change(null);
  assert.equal(c.frames.size,0);
});

test('tapping uses logical canvas coordinates at any pixel ratio and expires without page writes', t => {
  const c=mount(t);
  c.connect(540,300);
  const writes=c.updates;
  c.tap({changedTouches:[{x:135,y:225}]});
  c.advance(100);
  assert.deepEqual(c.renders.at(-1).touch,{x:180,y:300,age:0.1});
  assert.equal(c.taps.length,0);
  c.advance(2300);
  assert.equal(c.renders.at(-1).touch,null);
  assert.equal(c.updates,writes);
  assert.equal(c.frames.size,1);
});

test('viewport and page tap fallbacks follow scrolling and ignore stale or off-stage taps', t => {
  const c=mount(t);
  c.connect();
  const rect={left:20,top:-50,width:360,height:200};
  c.tap({detail:{x:280,y:400}});
  c.tap({changedTouches:[{clientX:120,clientY:30}]});
  c.taps.pop()([rect]);
  c.taps.pop()([rect,{scrollLeft:0,scrollTop:300}]);
  c.advance(100);
  assert.deepEqual(c.renders.at(-1).touch,{x:200,y:160,age:.1});
  c.tap({detail:{x:280,y:400}});
  c.taps.pop()([rect,{scrollLeft:0,scrollTop:300}]);
  c.tap({changedTouches:[{x:-1,y:120}]});
  c.advance(100);
  assert.deepEqual(c.renders.at(-1).touch,{x:520,y:300,age:.1});
  c.tap({detail:{x:280,y:400}});
  c.event('hide');
  c.event('show');
  c.connect();
  c.taps.pop()([rect,{scrollLeft:0,scrollTop:300}]);
  c.advance(100);
  assert.equal(c.renders.at(-1).touch,null);
});

test('previews, a new home or profile, and a breakthrough cancel interactions', t => {
  const c=mount(t);
  const tap=()=>c.tap({changedTouches:[{x:14,y:52}]});
  c.connect();
  for(const scene of [{...original,home:3},{...original,id:'fish-b'},{...original,preview:true}]){
    tap();
    c.advance(100);
    assert.ok(c.renders.at(-1).touch);
    c.change(scene);
    c.advance(100);
    assert.equal(c.renders.at(-1).touch,null);
  }
  tap();
  c.advance(100);
  assert.equal(c.renders.at(-1).touch,null);
  c.change(original);
  tap();
  c.change({...original,realm:1,burstId:1});
  tap();
  c.advance(100);
  assert.ok(c.renders.at(-1).burst>=0);
  assert.equal(c.renders.at(-1).touch,null);
});
