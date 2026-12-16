'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../miniprogram/lib/engine');
const {records}=require('../miniprogram/lib/records');
const d=E.parseDay;
const row=(date,reward,valid=true)=>({day:d(date),reward,valid});

test('empty periods and late completions do not enter personal records',()=>{
  const today=d('2026-12-16');
  for(const period of ['day','week','month']){
    const empty={rows:[],current:null,total:0};
    assert.deepEqual(records({log:[]},today,period),empty);
    const log=[row('2026-12-16',0,false)];
    assert.deepEqual(records({log},today,period),empty);
    log.unshift(row('2026-11-14',1));
    const view=records({log},today,period);
    assert.equal(view.total,1);
    assert.equal(view.current,null);
    assert.equal(view.rows[0].current,false);
  }
});

test('actual local days, Monday weeks and months use settled rewards across New Year',()=>{
  let s=E.init('0123456789abcdef',480,0);
  const act=(action,date)=>{
    s=E.transition(s,action,Date.parse(date+'T00:01:00+08:00')).state;
  };
  const start='2025-12-28';
  act({type:'create',title:'历练',kind:'major',category:0,start,repeat:'daily',due:1440},start);
  for(const date of [start,'2025-12-29','2025-12-30','2025-12-31','2026-01-01','2026-01-04','2026-01-05']){
    act({type:'complete',taskId:'t1',date},date);
  }
  const today=d('2026-01-05'),copy=structuredClone(s);
  const week=records(s,today,'week');
  assert.deepEqual(week.rows,[
    {rank:1,label:'2025.12.29 起',xp:6,count:5,current:false},
    {rank:2,label:'2026.01.05 起',xp:3,count:1,current:true},
    {rank:3,label:'2025.12.22 起',xp:3,count:1,current:false}
  ]);
  assert.deepEqual(week.current,week.rows[1]);
  assert.deepEqual(records(s,today,'month').rows,[
    {rank:1,label:'2025.12',xp:9,count:4,current:false},
    {rank:2,label:'2026.01',xp:3,count:3,current:true}
  ]);
  const days=records(s,today,'day');
  assert.equal(days.total,7);
  assert.deepEqual(days.rows[4],{rank:5,label:'2026.01.04',xp:0,count:1,current:false});
  assert.deepEqual(s,copy);
});

test('ties favor more on-time completions, then the newer period, including leap days',()=>{
  const log=[row('2024-02-28',1),row('2024-02-29',1),row('2024-02-29',0),
    row('2024-03-01',1),row('2024-03-01',0,false),row('2024-03-02',3)];
  const today=d('2024-03-02');
  const day=records({log},today,'day');
  assert.deepEqual(day.rows.map(r=>r.label),['2024.03.02','2024.02.29','2024.03.01','2024.02.28']);
  assert.deepEqual(records({log},today,'month').rows,[
    {rank:1,label:'2024.03',xp:4,count:2,current:true},
    {rank:2,label:'2024.02',xp:2,count:3,current:false}
  ]);
});

test('the top ten use the full log and still report a lower current rank',()=>{
  const today=d('2026-12-16');
  const log=Array.from({length:120},(_,i)=>({day:today-120+i,reward:1,valid:true}));
  log.unshift({...log[0]});
  log.push(row('2026-12-16',0));
  const view=records({log},today,'day');
  assert.equal(view.total,121);
  assert.equal(view.rows.length,10);
  assert.equal(view.rows[0].label,'2026.08.18');
  assert.equal(view.rows[9].rank,10);
  assert.ok(view.rows.every(r=>!r.current));
  assert.deepEqual(view.current,{rank:121,label:'2026.12.16',xp:0,count:1,current:true});
});
