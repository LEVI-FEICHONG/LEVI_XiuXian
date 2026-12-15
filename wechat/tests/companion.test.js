'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const E=require('../miniprogram/lib/engine');
const {companion,storyFor,collection}=require('../miniprogram/lib/companion');
const now=Date.parse('2026-12-16T10:00:00Z');
const today=E.localDay(now,480);
const fresh=()=>E.init('0123456789abcdef',480,now);
const row=(day,valid=true,kind='normal')=>({day,kind,valid,reward:0});

test('personality grows with practice and choices, mood responds to today without punishing rest',()=>{
  const s=fresh();
  const first=companion(s,today);
  assert.equal(first.mood,'calm');
  assert.equal(first.charm,-1);
  assert.equal(first.trait,companion({...s,practice:3},today).trait);
  for(let i=0;i<5;i++){
    s.mastery=[0,0,0,0,0];s.mastery[i]=5;
    assert.equal(companion(s,today).trait,i);
  }
  s.log.push(row(today-1),row(today,false));
  assert.equal(companion(s,today).mood,'calm');
  s.log.push(row(today));
  assert.equal(companion(s,today).mood,'glad');
  s.log.push(row(today));
  assert.equal(companion(s,today).mood,'excited');
  s.log.push(row(today));
  assert.equal(companion(s,today).mood,'proud');
  assert.equal(companion(s,today+1).mood,'calm');
  s.log=[row(today,true,'major')];
  assert.equal(companion(s,today).mood,'excited');
});

test('one story per on-time day, both endings affect different traits and persist on replay',()=>{
  const s=fresh();
  s.log.push(row(today,false));
  assert.equal(storyFor(s,today),null);
  s.log.push(row(today),row(today));
  const prior=structuredClone(s);
  const event=storyFor(s,today);
  assert.equal(event.done,false);
  assert.equal(event.choices.length,2);
  assert.notEqual(event.choices[0].trait,event.choices[1].trait);
  assert.equal(collection(s).pendingCount,1);
  for(const choice of [0,1]){
    const saved={...s,encounters:[{day:today,choice}]};
    const done=storyFor(saved,today);
    assert.equal(done.done,true);
    assert.equal(done.ending,event.choices[choice].ending);
    const pet=companion(saved,today);
    assert.equal(pet.trait,event.choices[choice].trait);
    assert.equal(pet.charm,event.id);
    assert.equal(companion(saved,today+1).charm,-1);
    assert.equal(collection(saved).count,1);
    assert.equal(collection(saved).pendingCount,0);
  }
  assert.deepEqual(s,prior);
});

test('collection covers all eight stories and offers paged access to old unresolved days',()=>{
  const s=fresh();
  s.log=Array.from({length:160},(_,i)=>row(today-159+i));
  const page=collection(s);
  assert.equal(page.pendingCount,160);
  assert.equal(page.pending[0].day,today);
  assert.notEqual(page.pending[0].day,collection(s,2).pending[0].day);
  s.encounters=s.log.slice().reverse().map((e,i)=>({day:e.day,choice:i%2}));
  const items=collection(s);
  assert.equal(items.count,8);
  assert.equal(items.pendingCount,0);
  assert.ok(items.items.every(x=>x.unlocked&&x.day!==undefined));
  assert.equal(items.items.reduce((n,x)=>n+x.count,0),160);
  assert.equal(items.items.find(x=>x.id===E.encounterIndex(s.id,today)).day,today);
});

test('trait scores show how many points came from each practice and from past decisions',()=>{
  const s=fresh(),day=today-3;
  s.mastery=[1,2,3,4,5];
  s.log.push(row(day));
  const index=storyFor(s,day).choices[1].trait;
  s.encounters=[{day,choice:1}];
  const pet=companion(s,today);
  assert.equal(pet.charm,-1);
  assert.equal(pet.scores[index].decisions,1);
  assert.equal(pet.scores[index].practice,E.practices[index]);
  assert.equal(pet.scores[index].total,s.mastery[index]+1);
  assert.equal(pet.scores.reduce((total,c)=>total+c.total,0),16);
});
