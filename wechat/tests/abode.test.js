'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../miniprogram/lib/engine');
const W=require('../miniprogram/lib/wire');
const day=86400000, start=Date.parse('2026-12-15T23:59:59.900+08:00');
const init=()=>E.init('0123456789abcdef',480,start);
const act=(s,a,at=s.lastTime)=>E.transition(s,a,at).state;
const status=s=>E.abode(s,s.lastTime);
const checkin={type:'checkin'};
const claim=id=>({type:'claim',id});
const home=id=>({type:'home',id});
function task(s,category=0,kind='normal',due=1440){
  return act(s,{type:'create',title:'阅读',repeat:'daily',category,kind,due,
    start:E.dateText(E.localDay(s.lastTime,s.offset))});
}
function complete(s,at,taskId='t1'){
  return act(s,{type:'complete',taskId,date:E.dateText(E.localDay(at,s.offset))},at);
}

test('legacy profiles get a free home without a migration or a BLE change',()=>{
  const old=init(),copy=structuredClone(old);
  const v=status(old);
  assert.equal(v.home,0);
  assert.deepEqual(v.homes.map(x=>[x.cost,x.owned]),[[0,true],[1,false],[4,false],[8,false]]);
  assert.equal(v.dew,0);
  assert.equal(v.checked,false);
  assert.equal(v.count,0);
  assert.equal(v.achievements.length,6);
  assert.equal(act(old,home(0)),old);
  assert.deepEqual(old,copy);
  assert.equal(old.abode,undefined);
  const moved=act(act(old,checkin),home(1));
  assert.deepEqual(W.pack(E.summary(moved)),W.pack({...E.summary(old),rev:2}));
  assert.deepEqual(old,copy);
});

test('daily reward uses profile midnight, rejects clock rollback and ignores supplied dates and amounts',()=>{
  const old=init();
  const first=act(old,{...checkin,date:'2040-01-01',reward:900,dew:900});
  assert.deepEqual(first.abode.days,[E.localDay(start,480)]);
  assert.equal(status(first).dew,1);
  assert.equal(status(first).checked,true);
  assert.equal(act(first,checkin,start+99),first);
  assert.throws(()=>act(first,checkin,start-1),/回拨/);
  assert.equal(E.abode(first,start+100).checked,false);
  const second=act(first,checkin,start+100);
  const later=act(second,checkin,start+9*day);
  assert.equal(status(later).dew,3);
  assert.equal(later.rev,3);
  assert.equal(later.xp,0);
  assert.deepEqual(later.log,[]);
  assert.deepEqual(later.mastery,old.mastery);
  assert.equal(later.challenge,null);
});

test('only earned achievements pay once, including on-time records in an old profile',()=>{
  const late=complete(task(init(),0,'normal',30),start);
  assert.throws(()=>act(late,claim('first')));
  assert.throws(()=>act(late,claim('missing')));
  let s=task(init(),0,'major');
  for(let i=1;i<5;i++)s=task(s,i);
  for(let i=0;i<5;i++)s=complete(s,start+i*day,'t'+(i+1));
  assert.equal(s.abode,undefined);
  const original=structuredClone(s);
  assert.deepEqual(status(s).achievements.filter(a=>a.met).map(a=>a.id),['first','days','major','arts']);
  for(const a of status(s).achievements.filter(a=>a.met)){
    const before=status(s).dew;
    s=act(s,{...claim(a.id),reward:9999});
    assert.equal(status(s).dew,before+a.reward);
    assert.equal(act(s,claim(a.id)),s);
  }
  assert.equal(s.xp,original.xp);
  assert.deepEqual(s.log,original.log);
  assert.deepEqual(s.mastery,original.mastery);
  assert.deepEqual(s.challenge,original.challenge);
});

test('seven nonconsecutive visits earn a claim, purchase is atomic and return visits are free',()=>{
  let s=init();
  for(let i=0;i<7;i++)s=act(s,checkin,start+i*2*day);
  assert.equal(status(s).dew,7);
  assert.throws(()=>act(s,home(3)),/灵露/);
  for(const invalid of [-1,4,'1',null,1.1])assert.throws(()=>act(s,home(invalid)));
  s=act(s,claim('visits'));
  assert.equal(status(s).dew,9);
  s=act(s,{...home(3),cost:0});
  assert.equal(status(s).dew,1);
  assert.equal(status(s).home,3);
  assert.equal(act(s,home(3)),s);
  s=act(act(s,home(1)),home(0));
  assert.throws(()=>act(s,home(2)),/灵露/);
  s=act(s,home(3));
  assert.deepEqual(s.abode.owned,[3,1]);
  assert.equal(status(s).dew,0);
  assert.equal(status(s).home,3);
  assert.equal(s.xp,0);
});

test('check-ins and achievement claims never satisfy challenges or consume task rewards',()=>{
  let s=task(init());
  for(let i=0;i<8;i++)s=complete(s,start+i*day);
  assert.equal(s.challenge.ready,false);
  s=act(act(s,claim('first')),checkin,start+8*day);
  assert.equal(s.challenge.ready,false);
  assert.throws(()=>act(s,claim('realm')));
  s=complete(s,s.lastTime);
  assert.equal(s.xp,9);
  assert.equal(s.challenge.ready,true);
  s=act(s,{type:'breakthrough'});
  assert.equal(status(s).achievements.find(a=>a.id==='realm').met,true);
  const next=act(s,claim('realm'));
  assert.equal(next.realm,1);
  assert.equal(next.xp,9);
  assert.equal(status(next).dew,status(s).dew+3);
});
