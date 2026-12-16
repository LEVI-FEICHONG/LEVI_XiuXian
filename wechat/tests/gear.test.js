'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../miniprogram/lib/engine');
const W=require('../miniprogram/lib/wire');
const S=require('../miniprogram/lib/store');
const {parseBackup}=require('../miniprogram/lib/backup');
const cloud=require('../cloudfunctions/cultivation/engine');

const start=Date.parse('2026-12-16T09:00:00+08:00'),day=86400000;
const fresh=()=>E.init('0123456789abcdef',480,start);
const step=(s,a,at=s.lastTime)=>E.transition(s,a,at).state;
const rename=name=>({type:'rename',name});
const equip=id=>({type:'equip',id});
const restore=s=>parseBackup(JSON.stringify(s));
const plan={type:'create',title:'读书',category:1,kind:'normal',repeat:'daily',due:1440,start:'2026-12-16'};
const done=(s,i,id='t1',date=i)=>step(s,{type:'complete',taskId:id,
  date:E.dateText(E.localDay(start+date*day,480))},start+i*day);
function earn(n){
  let s=step(fresh(),plan);
  for(let i=0;i<n;i++)s=done(s,i);
  return s;
}

test('old profiles retain every awarded stone without a migration or a BLE payload change',()=>{
  let s=step(fresh(),{...plan,kind:'major'});
  for(let i=0;i<4;i++)s=step(s,plan);
  for(let i=1;i<=4;i++)s=done(s,0,'t'+i);
  s=restore(done(s,1,'t5',0));
  assert.deepEqual(s.log.map(e=>e.reward),[3,1,1,0,0]);
  const before=structuredClone(s),view=E.treasury(s);
  assert.deepEqual([view.earned,view.stones,view.name,view.equipped],[5,5,'',0]);
  assert.deepEqual(view.items.map(item=>[item.id,item.name,item.cost]),[
    [1,'环月佩',1],[2,'祥云绶',5],[3,'琉璃灯',12],[4,'星罗盘',24],[5,'金莲法环',50]
  ]);
  assert.ok(view.items.every(item=>item.hint&&!item.owned&&!item.equipped));
  view.items[0].cost=0;
  assert.equal(E.treasury(s).items[0].cost,1);
  assert.equal(step(s,equip(0)),s);
  assert.equal(s.gear,undefined);
  const next=step(step(s,rename('鱼')),equip(2));
  assert.deepEqual(W.pack(E.summary(next)),W.pack({...E.summary(s),rev:s.rev+2}));
  assert.deepEqual(s,before);
});

test('free nicknames are trimmed, validated and idempotent on both engines',()=>{
  for(const engine of [E,cloud]){
    const old=fresh();
    for(const bad of [null,1,[],{},'','   ','··','张 三','a\nb','<鱼>','鱼🐟','123456789','𠮷'.repeat(9),'\ud800']){
      assert.throws(()=>engine.transition(old,rename(bad),start));
    }
    const name='𠮷·Abc123';
    const first=engine.transition(old,rename(' '+name+' '),start+1);
    assert.equal(first.result.code,'rename');
    assert.deepEqual(first.state,{...old,rev:1,lastTime:start+1,gear:{name,owned:[],equipped:0}});
    assert.equal(engine.transition(first.state,rename(name),start+2).state,first.state);
    const again=engine.transition(first.state,rename('𠮷'.repeat(8)),start+2);
    assert.equal(again.state.gear.name,'𠮷'.repeat(8));
    assert.equal(again.state.rev,2);
    assert.throws(()=>engine.transition(first.state,rename('鱼'),start),/回拨/);
    assert.deepEqual(restore(first.state),first.state);
  }
});

test('equipment costs are authoritative, one time only and independent of cultivation',()=>{
  const old=earn(6),before=structuredClone(old);
  for(const id of [-1,6,1.2,'1',null,undefined,false])assert.throws(()=>step(old,equip(id)));
  const forged={...equip(5),cost:0,owned:true,reward:9,xp:999,stones:999};
  for(const engine of [E,cloud]){
    assert.throws(()=>engine.transition(old,forged,old.lastTime),/灵石不足/);
    const paid=engine.transition(old,{...forged,id:2},old.lastTime);
    assert.deepEqual(paid.result,{code:'equip',reward:0,stones:-5});
    assert.equal(engine.treasury(paid.state).stones,1);
    assert.deepEqual(paid.state.gear,{name:'',owned:[2],equipped:2});
  }
  let s=step(step(old,equip(2)),equip(1));
  assert.equal(E.treasury(s).stones,0);
  assert.equal(step(s,equip(1),s.lastTime+1),s);
  assert.deepEqual(restore(s),s);
  s=step(step(s,rename('流光')),equip(0));
  assert.ok(E.treasury(s).items.every(item=>!item.equipped));
  assert.deepEqual(restore(s),s);
  s=step(s,equip(2));
  assert.deepEqual(s,{...old,rev:old.rev+5,gear:{name:'流光',owned:[2,1],equipped:2}});
  assert.equal(E.treasury(s).stones,0);
  assert.deepEqual(E.treasury(s).items.filter(i=>i.owned).map(i=>i.equipped),[false,true]);
  assert.deepEqual(old,before);
  assert.equal(E.treasury(done(restore(s),6)).stones,1);
});

test('all five purchases coexist with visits, choices and breakthroughs in backups',()=>{
  let s=earn(92);
  s=step(s,{type:'checkin'});
  s=step(s,{type:'encounter',day:E.localDay(start,480),choice:1});
  s=step(s,rename('小白'));
  const original=s;
  for(const id of [5,1,3,2,4])s=step(s,equip(id));
  assert.equal(E.treasury(s).stones,0);
  assert.deepEqual(s.challenge,original.challenge);
  assert.deepEqual(E.abode(s,s.lastTime),E.abode(original,original.lastTime));
  s=step(restore(s),{type:'breakthrough'});
  assert.equal(s.realm,1);
  assert.deepEqual(restore(s),s);
});

test('local and exported profiles reject invalid names, balances, ownership and reused revisions',async t=>{
  const initial=step(step(step(earn(1),{type:'checkin'}),equip(1)),rename('小鱼'));
  let saved=initial;
  global.wx={getStorageSync:()=>structuredClone(saved),setStorageSync:()=>assert.fail('never reset')};
  t.after(()=>{delete global.wx});
  assert.deepEqual(await S.load(),initial);
  for(const edit of [
    s=>{s.gear=null},s=>{s.gear=[]},s=>{s.gear.name=' 小鱼'},s=>{s.gear.name='🐟'},
    s=>{s.gear.name=null},s=>{s.gear.stones=100},s=>{delete s.gear.equipped},
    s=>{s.gear={name:'',owned:[],equipped:0}},s=>{s.gear.owned='1'},
    s=>{s.gear.owned=[0]},s=>{s.gear.owned=['1']},s=>{s.gear.equipped='1'},
    s=>{s.gear.owned=[2];s.gear.equipped=2},s=>{s.gear.owned=[6];s.gear.equipped=6},
    s=>{s.gear.owned.push(1);s.rev++},s=>{s.gear.equipped=2},s=>{s.gear.equipped=0},
    s=>{s.rev--},s=>{s.log[0].seq=s.rev},s=>{s.xp++}
  ]){
    saved=structuredClone(initial);
    edit(saved);
    assert.throws(()=>restore(saved),undefined,String(edit));
    await assert.rejects(S.load(),undefined,String(edit));
  }
  // 购买之前的空闲版本无法用于付款，之后签到或卸下也需要单独的版本。
  for(const later of [{type:'checkin'},equip(0)]){
    saved=step(step(earn(1),equip(1)),later,start+day);
    assert.deepEqual(restore(saved),saved);
    saved.log[0].seq++;
    assert.throws(()=>restore(saved));
    await assert.rejects(S.load());
  }
});

test('failed writes, stale purchases and retries never spend twice',async t=>{
  let saved=earn(6),writes=0;
  const before=saved;
  t.mock.timers.enable({apis:['Date'],now:before.lastTime});
  global.wx={
    getStorageSync:()=>structuredClone(saved),
    setStorageSync(_,value){if(++writes===1)throw Error('full');saved=structuredClone(value);}
  };
  t.after(()=>{delete global.wx});
  await assert.rejects(S.apply(before,equip(2)),/full/);
  assert.deepEqual(await S.load(),before);
  const purchased=await S.apply(before,equip(2));
  await assert.rejects(S.apply(before,equip(1)),/档案已更新/);
  assert.equal((await S.apply(purchased.state,equip(2))).result.code,'duplicate');
  assert.equal(E.treasury(await S.load()).stones,1);
  assert.equal(writes,2);
});

test('adding gear to an inconsistent legacy profile cannot make the saved profile unreadable',async t=>{
  const initial={...fresh(),xp:1};
  t.mock.timers.enable({apis:['Date'],now:start});
  global.wx={
    getStorageSync:()=>structuredClone(initial),
    setStorageSync:()=>assert.fail('do not overwrite the legacy profile')
  };
  t.after(()=>{delete global.wx;});
  for(const action of [rename('浮光'),equip(1)]){
    await assert.rejects(S.apply(await S.load(),action),/灵鱼记录异常/);
    assert.deepEqual(await S.load(),initial);
  }
});
