'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../miniprogram/lib/engine');
const {buildJournal}=require('../miniprogram/lib/journal');
const d=E.parseDay;
const newProfile=(offset=480)=>E.init('0123456789abcdef',offset,0);
const step=(s,action,date,time='12:00')=>E.transition(s,action,
  Date.parse(date+'T'+time+':00Z')-s.offset*60000).state;
const add=(s,date,category=0,kind='normal')=>step(s,{
  type:'create',title:'修炼',kind,category,start:date,repeat:'daily',due:1440
},date,'00:00');
const done=(s,date,taskId='t1',planned=date,time)=>step(s,{type:'complete',taskId,date:planned},date,time);
const cell=(view,date)=>view.days.find(x=>x.day===d(date));
const zero={xp:0,valid:0,late:0,major:0,activeDays:0,checkins:0,best:0};

test('an empty legacy profile opens today in a Monday-first grid without creating any records',()=>{
  const s=newProfile(),today=d('2024-02-15'),copy=structuredClone(s);
  const view=buildJournal(s,today);
  assert.equal(view.title,'2024年2月');
  assert.equal(view.selected,today);
  assert.equal(view.date,'2024-02-15');
  assert.equal(view.prev,null);
  assert.equal(view.next,null);
  assert.equal(view.days.length,35);
  assert.equal(new Set(view.days.map(c=>c.id)).size,35);
  assert.deepEqual(view.days.slice(0,4).map(c=>c.label),['','','',1]);
  assert.equal(view.days[31].label,29);
  assert.equal(view.days[32].label,'');
  assert.ok(cell(view,'2024-02-15').selected&&cell(view,'2024-02-15').today);
  assert.ok(cell(view,'2024-02-16').future);
  assert.equal(buildJournal(s,today,today+5).selected,today);
  assert.equal(buildJournal(s,today,null).selected,today);
  assert.deepEqual(view.month,zero);
  assert.deepEqual(view.total,zero);
  assert.ok(view.practices.every(p=>p.percent===0));
  assert.deepEqual(view.detail.rows,[]);
  assert.deepEqual(s,copy);
});

test('month navigation clamps leap days, year boundaries, earliest check-in and the current month',()=>{
  const s=step(newProfile(),{type:'checkin'},'2023-12-31');
  const today=d('2024-03-04');
  const jan=buildJournal(s,today,d('2024-01-31'));
  assert.equal(jan.prev,d('2023-12-31'));
  assert.equal(jan.next,d('2024-02-29'));
  assert.equal(jan.days[0].label,1);
  assert.equal(buildJournal(s,today,jan.next).next,today);
  const dec=buildJournal(s,today,jan.prev);
  assert.equal(dec.prev,null);
  assert.equal(dec.next,d('2024-01-31'));
  assert.ok(cell(dec,'2023-12-31').signed);
  assert.ok(dec.detail.signed);
  assert.equal(dec.month.checkins,1);
  assert.equal(dec.month.activeDays,0);
  assert.equal(jan.month.checkins,0);
  assert.equal(jan.total.checkins,1);
  assert.equal(buildJournal(s,today,d('2023-01-01')).title,'2023年12月');
  assert.equal(buildJournal(s,d('2025-03-31')).days.length,42);
  assert.equal(buildJournal(s,d('2025-03-31')).prev,d('2025-02-28'));
});

test('qualifying days can span months but the monthly longest run stops at month boundaries',()=>{
  let s=add(newProfile(),'2025-12-30');
  for(const date of ['2025-12-30','2025-12-31','2026-01-01','2026-01-02','2026-01-05'])s=done(s,date);
  s.encounters=[{day:d('2026-01-01'),choice:0,seq:s.rev+1,at:s.lastTime}];
  const copy=structuredClone(s);
  const jan=buildJournal(s,d('2026-01-05'));
  assert.deepEqual(jan.month,{...zero,xp:3,valid:3,activeDays:3,best:2});
  assert.deepEqual(jan.total,{...zero,xp:5,valid:5,activeDays:5,best:4});
  assert.equal(cell(jan,'2026-01-01').encounter,'done');
  assert.equal(cell(jan,'2026-01-02').encounter,'pending');
  assert.equal(cell(jan,'2026-01-03').encounter,'');
  assert.equal(jan.prev,d('2025-12-05'));
  assert.equal(buildJournal(s,d('2026-01-05'),jan.prev).prev,null);
  assert.deepEqual(s,copy);
});

test('on-time tasks above quota count in the practice mix and major events without inventing XP',()=>{
  const date='2026-12-15';
  let s=newProfile(-210);
  s=add(s,date,1,'major');
  s=add(s,date,0);
  s=add(s,date,0);
  s=add(s,date,2,'major');
  for(let n=1;n<=4;n++)s=done(s,date,'t'+n,date,'23:48');
  const view=buildJournal(s,d(date));
  assert.deepEqual(view.month,{...zero,xp:5,valid:4,major:2,activeDays:1,best:1});
  assert.deepEqual(view.practices.map(p=>[p.count,p.xp,p.percent]),[[2,2,50],[1,3,25],[1,0,25],[0,0,0],[0,0,0]]);
  assert.equal(view.detail.xp,5);
  assert.equal(view.detail.valid,4);
  assert.equal(view.detail.rows[0].reward,'已达上限');
  assert.equal(view.detail.rows[0].kind,'重大事件');
  assert.equal(view.detail.rows[0].practice,E.practices[2]);
  assert.equal(view.detail.rows[0].when,'23:48');
  assert.equal(view.detail.rows[3].reward,'+3 修为');
});

test('backfilled tasks belong to the actual local day, with the planned date still visible',()=>{
  let s=add(newProfile(840),'2026-11-29',4,'major');
  s=done(s,'2026-12-01','t1','2026-11-29','00:06');
  const today=d('2027-01-04');
  const december=buildJournal(s,today,d('2026-12-01'));
  assert.equal(december.prev,null);
  assert.deepEqual(december.month,{...zero,late:1});
  assert.equal(december.detail.late,1);
  assert.equal(december.detail.rows[0].planned,'2026-11-29');
  assert.equal(december.detail.rows[0].when,'00:06');
  assert.equal(december.detail.rows[0].reward,'逾期');
  assert.equal(cell(december,'2026-12-01').encounter,'');
  assert.equal(cell(december,'2026-12-01').late,1);
  assert.equal(buildJournal(s,today).prev,d('2026-12-04'));
});

test('day details paginate newest first without truncating calendar totals or older records',()=>{
  const date='2026-12-15',today=d(date);
  let s=newProfile();
  for(let i=1;i<=101;i++)s=add(s,date);
  for(let i=1;i<=101;i++)s=done(s,date,'t'+i);
  const first=buildJournal(s,today);
  assert.equal(first.detail.totalRows,101);
  assert.equal(first.detail.page,1);
  assert.equal(first.detail.pages,3);
  assert.equal(first.month.valid,101);
  const second=buildJournal(s,today,today,2),last=buildJournal(s,today,today,99);
  assert.equal(last.detail.page,3);
  assert.deepEqual([first,second,last].map(v=>v.detail.rows.length),[50,50,1]);
  assert.deepEqual([first,second,last].flatMap(v=>v.detail.rows.map(r=>r.id)),s.log.map(r=>r.id).reverse());
});
