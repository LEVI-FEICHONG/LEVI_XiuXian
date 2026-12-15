'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../miniprogram/lib/engine');
const S=require('../miniprogram/lib/store');
const {parseBackup}=require('../miniprogram/lib/backup');
const cloud=require('../cloudfunctions/cultivation/engine');

const id='0123456789abcdef',start=Date.parse('2026-12-15T23:59:59.900+08:00');
const day=86400000,today=E.localDay(start,480);
const init=()=>E.init(id,480,start);
const step=(s,a,at=s.lastTime)=>E.transition(s,a,at).state;
const task=(s,kind='normal')=>step(s,{type:'create',title:'读书',category:1,kind,
  repeat:'daily',due:1440,start:E.dateText(today)});
const complete=(s,at=start,taskId='t1',date=E.localDay(at,480))=>
  step(s,{type:'complete',taskId,date:E.dateText(date)},at);
const choose=(d=today,choice=0)=>({type:'encounter',day:d,choice});
const restore=s=>parseBackup(JSON.stringify(s));

test('each profile gets reproducible, balanced stories without adjacent repeats',()=>{
  const stories=Array.from({length:800},(_,i)=>E.encounterIndex(id,20000+i));
  const other='0123456789abcdff';
  // 旧档只保存日期和选项，这组固定结果防止升级时把原选择映射到其他故事。
  assert.deepEqual(stories.slice(0,16),[1,6,5,2,4,3,7,0,6,0,1,7,5,3,4,2]);
  assert.notDeepEqual(stories,stories.map((_,i)=>E.encounterIndex(other,20000+i)));
  for(let i=0;i<stories.length;i++){
    assert.ok(Number.isInteger(stories[i])&&stories[i]>=0&&stories[i]<8);
    assert.equal(stories[i],cloud.encounterIndex(id,20000+i));
    if(i)assert.notEqual(stories[i],stories[i-1]);
  }
  for(let n=0;n<8;n++)assert.equal(stories.filter(i=>i===n).length,100);
});

test('a decision survives restore and retries cannot change it or alter cultivation',()=>{
  const old=complete(task(init())),before=structuredClone(old);
  assert.deepEqual(restore(old),old);
  assert.equal(old.encounters,undefined);
  const {state,result}=E.transition(old,{...choose(),at:0,seq:1,reward:9,dew:99},start);
  assert.equal(result.code,'encounter');
  assert.equal(result.reward,0);
  assert.deepEqual(old,before);
  assert.deepEqual(state,{...old,rev:3,encounters:[{day:today,choice:0,seq:3,at:start}]});
  assert.deepEqual(E.abode(state,start),E.abode(old,start));
  const loaded=restore(state);
  for(const value of [0,1]){
    const retry=E.transition(loaded,choose(today,value),start+day);
    assert.equal(retry.state,loaded);
    assert.equal(retry.result.code,'duplicate');
  }
});

test('only on-time work qualifies, including a capped major event on a later date',()=>{
  assert.throws(()=>step(init(),choose()));
  const late=complete(task(init()),start+100,'t1',today);
  assert.equal(late.log[0].valid,false);
  for(const d of [today,today+1])assert.throws(()=>step(late,choose(d)));
  let s=task(init(),'major');
  for(let i=0;i<3;i++)s=complete(s,start+i*day);
  assert.equal(s.log[2].reward,0);
  assert.equal(s.log[2].valid,true);
  s=step(s,choose(today+2,1));
  assert.deepEqual(restore(s),s);
  for(const d of [today+3,today-1,String(today),today+0.1,null])assert.throws(()=>step(s,choose(d)));
  for(const c of [-1,2,0.5,null,'0',false])assert.throws(()=>step(s,choose(today,c)));
  assert.throws(()=>step(s,choose(),start),/回拨/);
});

test('past choices can be made out of day order among visits, new tasks and challenge events',()=>{
  let s=task(init());
  for(let i=0;i<8;i++){
    s=complete(s,start+i*day);
    s=step(s,{type:'checkin'});
  }
  const challenge=s.challenge;
  s=step(s,choose(today+7));
  s=step(s,choose(today,1),s.lastTime+day);
  s=step(s,{type:'checkin'});
  s=step(s,choose(today+4));
  assert.deepEqual(s.challenge,challenge);
  assert.deepEqual(s.encounters.map(v=>v.day),[today+7,today,today+4]);
  assert.deepEqual(restore(s),s);
  const collision=structuredClone(s);
  collision.challenge.after=collision.encounters[0].seq;
  assert.throws(()=>restore(collision));
  s=complete(s,s.lastTime);
  assert.equal(s.challenge.ready,true);
  s=step(s,{type:'breakthrough'});
  assert.deepEqual(restore(s),s);
});

test('backup and local validation reject impossible dates, order, duplicates and extra fields',async t=>{
  let s=complete(task(init()));
  s=step(s,{type:'checkin'});
  s=step(s,choose());
  s=complete(s,start+day);
  s=step(s,choose(today+1,1));
  s=step(s,{type:'practice',practice:1});
  s=step(s,{type:'practice',practice:2});
  let saved=s;
  global.wx={getStorageSync:()=>structuredClone(saved),setStorageSync:()=>assert.fail('never reset')};
  t.after(()=>{delete global.wx});
  assert.deepEqual(restore(s),s);
  assert.deepEqual(await S.load(),s);
  for(const edit of [
    a=>{a.encounters=null},a=>{a.encounters=[]},a=>{a.encounters={}},
    a=>{a.encounters[1].day=today},a=>{a.encounters[1].day=today+2},
    a=>{a.encounters[0].choice='1'},a=>{a.encounters[0].choice=2},
    a=>{a.encounters[0].reward=1},a=>{a.encounters.reverse()},
    a=>{a.encounters[0].seq=2},a=>{a.encounters[0].at--},a=>{a.encounters[1].at++},
    a=>{a.encounters[0].day=today+1;a.encounters[1].day=today},
    a=>{a.encounters[0].seq=3;a.abode.days[0]=today-1}
  ]){
    saved=structuredClone(s);
    edit(saved);
    assert.throws(()=>restore(saved),undefined,String(edit));
    await assert.rejects(S.load(),undefined,String(edit));
  }
});

test('a failed local write leaves the day undecided, and a committed retry is read only',async t=>{
  let saved=complete(task(init())),writes=0;
  t.mock.timers.enable({apis:['Date'],now:start});
  global.wx={
    getStorageSync:()=>structuredClone(saved),
    setStorageSync(_,v){if(++writes===1)throw Error('full');saved=structuredClone(v);}
  };
  t.after(()=>{delete global.wx});
  await assert.rejects(S.apply(saved,choose()),/full/);
  assert.equal(saved.encounters,undefined);
  const result=await S.apply(saved,choose());
  assert.deepEqual(await S.load(),result.state);
  assert.equal((await S.apply(saved,choose(today,1))).result.code,'duplicate');
  assert.equal(writes,2);
});
