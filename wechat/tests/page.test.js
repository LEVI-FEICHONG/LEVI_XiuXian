'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const E = require('../miniprogram/lib/engine');
const S = require('../miniprogram/lib/store');

const sunday = Date.parse('2026-12-13T23:59:59.500+08:00');
const task = {type:'create', title:'Walk', kind:'normal', repeat:'daily',
  category:0, start:'2026-12-13', due:1440};
const tap = dataset => ({currentTarget:{dataset}});

async function openPage(t, initial) {
  t.mock.timers.enable({apis:['Date', 'setTimeout'], now:sunday});
  const saved = initial || E.transition(E.init('0123456789abcdef', 480, sunday), task, sunday).state;
  const storage = new Map([['levi.cultivation.v03.local',saved]]);
  global.wx = {
    getStorageSync(name) { return structuredClone(storage.get(name)); },
    setStorageSync(name, value) { storage.set(name,structuredClone(value)); },
    showToast() {}
  };
  let page;
  global.Page = definition => { page = definition; };
  const source = require.resolve('../miniprogram/pages/index/index');
  delete require.cache[source];
  require(source);
  t.after(() => {
    page.onUnload();
    delete require.cache[source];
    delete global.Page;
    delete global.wx;
  });
  page.setData = patch => {
    for (const [name, value] of Object.entries(patch)) {
      if (name.startsWith('form.')) page.data.form[name.slice(5)] = value;
      else page.data[name] = value;
    }
  };
  page.alive = page.visible = true;
  await page.load();
  return page;
}

test('returning on Monday uses the new day for both the daily reward and the draft', async t => {
  const page = await openPage(t);
  page.setField({...tap({field:'title'}), detail:{value:'Read'}});
  page.onHide();
  t.mock.timers.tick(1500);
  page.onShow();
  assert.equal(page.data.today, '2026-12-14');
  assert.equal(page.data.date, '2026-12-14');
  assert.equal(page.data.form.start, '2026-12-14');
  assert.equal(page.data.form.title, 'Read');
  await page.complete(tap({id:'t1', date:page.data.date}));
  await page.create();
  const saved = await S.load();
  assert.equal(saved.xp, 1);
  assert.equal(saved.tasks[1].start, saved.log[0].date);
  assert.equal(saved.log.length, 1);
});

test('foreground midnight clears yesterday’s completion and stops updating when hidden', async t => {
  const page = await openPage(t);
  await page.complete(tap({id:'t1', date:'2026-12-13'}));
  assert.equal(page.data.rows[0].done, true);
  t.mock.timers.tick(500);
  assert.equal(page.data.date, '2026-12-14');
  assert.equal(page.data.rows[0].done, false);
  await page.complete(tap({id:'t1', date:page.data.date}));
  assert.equal((await S.load()).xp, 2);
  page.onHide();
  t.mock.timers.tick(86400000);
  assert.equal(page.data.today, '2026-12-14');
  page.onShow();
  assert.equal(page.data.date, '2026-12-15');
});

test('manual history and future draft survive rollover, and the home shortcut selects today', async t => {
  const page = await openPage(t);
  page.setDate({detail:{value:'2026-12-09'}});
  page.setField({...tap({field:'start'}), detail:{value:'2026-12-20'}});
  page.onHide();
  t.mock.timers.tick(1000);
  page.onShow();
  page.changeTab(tap({tab:'tasks'}));
  assert.equal(page.data.date, '2026-12-09');
  assert.equal(page.data.rows.length, 0);
  page.changeTab(tap({tab:'tasks', today:true}));
  assert.equal(page.data.date, '2026-12-14');
  assert.equal(page.data.form.start, '2026-12-20');
  assert.equal(page.data.rows[0].title, 'Walk');
  page.setDate({detail:{value:'2026-12-13'}});
  await page.complete(tap({id:'t1', date:'2026-12-13'}));
  assert.equal((await S.load()).log[0].valid, false);
});

test('a tap from a stale row never completes another day, even before the timer runs', async t => {
  const page = await openPage(t);
  const old = tap({id:'t1', date:'2026-12-13'});
  t.mock.timers.setTime(sunday + 1000);
  await page.complete(old);
  assert.equal((await S.load()).log.length, 0);
  assert.equal(page.data.date, '2026-12-14');
  await page.complete(old);
  assert.equal((await S.load()).log.length, 0);
  await page.complete(tap({id:'t1', date:'2026-12-14'}));
  assert.equal((await S.load()).xp, 1);
});

test('creation across midnight refreshes the default start before saving', async t => {
  const page = await openPage(t);
  page.setField({...tap({field:'title'}), detail:{value:'Read'}});
  t.mock.timers.setTime(sunday + 1000);
  await page.create();
  const saved = await S.load();
  assert.equal(saved.tasks.length, 2);
  assert.equal(E.dateText(saved.tasks[1].start), '2026-12-14');
});

const emptyProfile = () => E.init('aaaaaaaabbbbbbbb', 0, sunday);

function backupText() {
  const created = E.transition(E.init('1111111122222222', 480, sunday), task, sunday).state;
  return JSON.stringify(E.transition(created, {type:'complete', taskId:'t1', date:'2026-12-13'}, sunday).state);
}

function clipboard(text, confirm=true) {
  wx.getClipboardData = options => options.success({data:text});
  wx.showModal = options => options.success({confirm});
}

test('restore previews the archive and resumes the original revision with no automatic device sync', async t => {
  const page = await openPage(t, emptyProfile());
  const text = backupText();
  clipboard(text);
  let preview;
  wx.showModal = options => { preview = options.content; options.success({confirm:true}); };
  page.data.secret = 'not-a-key';
  await page.restoreData();
  assert.match(preview, /1111111122222222/);
  assert.doesNotMatch(preview, /Walk/);
  assert.deepEqual(await S.load(), JSON.parse(text));
  assert.equal(page.data.summary.xp, 1);
  assert.equal(page.data.secret, '');
  assert.equal(page.verified, false);
  assert.equal(page.data.canRestore, false);
  t.mock.timers.tick(1000);
  await page.complete(tap({id:'t1', date:'2026-12-14'}));
  const next = await S.load();
  assert.equal(next.rev, 3);
  assert.equal(next.xp, 2);
});

test('cancelling, invalid clipboard data or a storage failure preserves the empty profile', async t => {
  const page = await openPage(t, emptyProfile());
  clipboard(backupText(), false);
  await page.restoreData();
  assert.deepEqual(await S.load(), emptyProfile());
  clipboard('invalid backup containing private text');
  await page.restoreData();
  assert.ok(page.data.error);
  assert.doesNotMatch(page.data.error, /private text/);
  assert.deepEqual(await S.load(), emptyProfile());
  clipboard(backupText());
  wx.setStorageSync = () => { throw Error('quota'); };
  await page.restoreData();
  assert.deepEqual(await S.load(), emptyProfile());
  assert.deepEqual(page.state, emptyProfile());
  assert.equal(page.data.working, false);
});

test('restoration cannot replace an active profile or run during a BLE connection', async t => {
  const page = await openPage(t, emptyProfile());
  clipboard(backupText());
  page.data.connected = true;
  await page.restoreData();
  assert.deepEqual(await S.load(), emptyProfile());
  page.data.connected = false;
  await page.action({type:'practice', practice:3});
  const active = await S.load();
  assert.equal(page.data.canRestore, false);
  await page.restoreData();
  assert.deepEqual(await S.load(), active);
});

test('local state is rechecked after the confirmation dialog before writing a backup', async t => {
  const page = await openPage(t, emptyProfile());
  clipboard(backupText());
  const newer = E.transition(emptyProfile(), task, sunday).state;
  wx.showModal = options => {
    wx.setStorageSync('levi.cultivation.v03.local', newer);
    options.success({confirm:true});
  };
  await page.restoreData();
  assert.deepEqual(await S.load(), newer);
  assert.ok(page.data.error);
  assert.deepEqual(page.state, newer);
  assert.equal(await page.action({type:'practice', practice:3}), true);
  assert.deepEqual((await S.load()).tasks, newer.tasks);
});

test('a cloud environment cannot import a local profile', t => {
  const config = require('../miniprogram/config');
  const source = require.resolve('../miniprogram/lib/store');
  const original = require.cache[source], env = config.cloudEnv;
  try {
    config.cloudEnv = 'test-env';
    delete require.cache[source];
    const cloudStore = require(source);
    assert.equal(cloudStore.canRestore(emptyProfile()), false);
    assert.throws(() => cloudStore.prepareRestore(emptyProfile(), backupText()), /本地/);
  } finally {
    config.cloudEnv = env;
    require.cache[source] = original;
  }
});

test('a stale page cannot overwrite a restored profile even if revisions match', async t => {
  const page = await openPage(t);
  const other = E.transition(emptyProfile(), {type:'practice',practice:3}, sunday).state;
  assert.equal(other.rev, page.state.rev);
  wx.setStorageSync('levi.cultivation.v03.local', other);
  page.verified = true;
  page.data.secret = 'session';
  assert.equal(await page.action({type:'practice',practice:2}), false);
  assert.deepEqual(await S.load(), other);
  assert.deepEqual(page.state, other);
  assert.equal(page.verified, false);
  assert.equal(page.data.secret, '');
});

test('a synced empty profile stays protected after disconnect and restart', async t => {
  const page = await openPage(t, emptyProfile());
  clipboard(backupText());
  page.data.connected = true;
  page.ble = {
    async sync(profile) {return {rev:profile.rev,status:0};},
    async dispose() {}
  };
  await page.sync();
  page.data.connected = false;
  assert.equal(page.data.canRestore, false);
  assert.deepEqual(await S.load(), emptyProfile());
  const storePath = require.resolve('../miniprogram/lib/store');
  const original = require.cache[storePath];
  delete require.cache[storePath];
  try {
    const restarted = require(storePath);
    assert.equal(restarted.canRestore(await restarted.load()), false);
  } finally {
    require.cache[storePath] = original;
  }
  await page.restoreData();
  assert.deepEqual(await S.load(), emptyProfile());
});

test('a backup dated in the future is refused until the phone clock catches up', async t => {
  const page = await openPage(t, emptyProfile());
  const future = E.init('1111111122222222', 480, sunday+1000);
  clipboard(JSON.stringify(future));
  await page.restoreData();
  assert.deepEqual(await S.load(), emptyProfile());
  assert.ok(page.data.error);
  t.mock.timers.tick(1000);
  await page.restoreData();
  assert.deepEqual(await S.load(), future);
});

test('the realm guide changes only the illustration and always returns to the live fish', async t => {
  const page = await openPage(t);
  const saved = await S.load();
  page.verified = true;
  page.data.connected = true;
  page.lastSyncedRev = saved.rev;
  page.syncState = () => assert.fail('preview cannot sync');
  page.inspectRealm(tap({realm:7}));
  assert.equal(page.data.scene.realm, 7);
  assert.equal(page.data.scene.preview, true);
  assert.equal(page.data.guide.name, '真龙');
  assert.equal(page.data.guide.threshold, 600);
  assert.equal(page.data.summary.realm, 0);
  await page.breakthrough();
  await page.selectPractice(tap({index:3}));
  t.mock.timers.tick(1000);
  assert.deepEqual(await S.load(), saved);
  page.inspectRealm(tap({realm:9}));
  assert.equal(page.data.scene.realm, 7);
  page.changeTab(tap({tab:'tasks'}));
  page.changeTab(tap({tab:'fish'}));
  assert.equal(page.data.scene.preview, false);
  assert.equal(page.data.scene.realm, 0);
  assert.equal(page.data.scene.burstId, 0);
});

test('only a committed breakthrough triggers the live animation and practice changes keep its ID', async t => {
  let state = E.init('0123456789abcdef',480,sunday-10*86400000);
  state = E.transition(state,{...task, start:'2026-12-03'},state.lastTime).state;
  for (let i=0;i<9;i++) {
    const at=state.lastTime+86400000;
    state=E.transition(state,{type:'complete',taskId:'t1',date:E.dateText(E.localDay(at,480))},at).state;
  }
  const page=await openPage(t,state);
  assert.equal(page.data.scene.phase,'ready');
  assert.equal(page.data.scene.burstId,0);
  const write=wx.setStorageSync;
  const scrolls=[],messages=[];
  wx.pageScrollTo=options=>scrolls.push(options.scrollTop);
  wx.showToast=options=>messages.push(options.title);
  wx.setStorageSync=()=>{throw Error('quota');};
  await page.breakthrough();
  assert.equal(page.data.scene.burstId,0);
  assert.equal(page.data.scene.realm,0);
  assert.deepEqual(scrolls,[]);
  assert.ok(page.data.error);
  messages.length=0;
  wx.setStorageSync=write;
  await page.breakthrough();
  assert.deepEqual(scrolls,[0]);
  assert.deepEqual(messages,[]);
  assert.equal(page.data.celebrating,true);
  t.mock.timers.tick(2300);
  assert.equal(page.data.celebrating,false);
  assert.equal(page.data.scene.realm,1);
  assert.equal(page.data.scene.burstId,1);
  assert.equal(page.data.scene.tier,1);
  assert.equal((await S.load()).xp,9);
  await page.selectPractice(tap({index:4}));
  assert.equal(page.data.scene.practice,4);
  assert.equal(page.data.scene.tier,0);
  assert.equal(page.data.scene.burstId,1);
  page.inspectRealm(tap({realm:2}));
  page.returnToFish();
  assert.equal(page.data.scene.realm,1);
  assert.equal(page.data.scene.burstId,1);
  assert.equal((await S.load()).rev,state.rev+2);
});

test('home previews stay local, purchases need confirmation, and switching tabs restores the live scene',async t=>{
  const page=await openPage(t);
  const initial=await S.load();
  page.changeTab(tap({tab:'abode'}));
  page.previewHome(tap({id:1}));
  assert.equal(page.data.scene.home,1);
  assert.equal(page.data.scene.preview,true);
  assert.equal(page.data.abode.home,0);
  wx.showModal=()=>assert.fail('cannot buy without dew');
  await page.useHome();
  assert.deepEqual(await S.load(),initial);
  assert.equal(page.data.syncText,'尚未同步');
  await page.checkin();
  const signed=await S.load();
  assert.equal(page.data.abode.dew,1);
  assert.equal(page.data.place.id,1);
  wx.showModal=options=>options.success({confirm:false});
  await page.useHome();
  assert.deepEqual(await S.load(),signed);
  wx.showModal=options=>options.success({confirm:true});
  await page.useHome();
  assert.equal(page.data.abode.dew,0);
  assert.equal(page.data.scene.preview,false);
  assert.equal(page.data.abode.home,1);
  assert.deepEqual((await S.load()).abode.owned,[1]);
  page.previewHome(tap({id:3}));
  page.changeTab(tap({tab:'fish'}));
  assert.equal(page.data.scene.home,1);
  assert.equal(page.data.scene.preview,false);
  page.inspectRealm(tap({realm:7}));
  assert.equal(page.data.scene.home,1);
  assert.equal(page.data.scene.preview,true);
  page.changeTab(tap({tab:'abode'}));
  page.previewHome(tap({id:0}));
  wx.showModal=()=>assert.fail('free switch should not prompt');
  await page.useHome();
  assert.equal(page.data.abode.home,0);
  assert.equal((await S.load()).rev,initial.rev+3);
});

test('check-in and claim results survive reload, reset at profile midnight and never double award',async t=>{
  const page=await openPage(t);
  page.changeTab(tap({tab:'abode'}));
  assert.equal(page.data.abode.readyCount,0);
  await page.complete(tap({id:'t1',date:page.data.today}));
  assert.equal(page.data.abode.readyCount,1);
  await Promise.all([page.checkin(),page.checkin()]);
  await page.checkin();
  await page.claim(tap({id:'first'}));
  await page.claim(tap({id:'first'}));
  await page.load();
  assert.equal(page.data.abode.readyCount,0);
  assert.equal(page.data.abode.dew,2);
  assert.equal(page.data.abode.week.length,7);
  assert.equal(page.data.abode.week[6].signed,true);
  assert.equal(page.data.abode.checked,true);
  t.mock.timers.tick(500);
  assert.equal(page.data.abode.checked,false);
  assert.equal(page.data.abode.week[5].signed,true);
  await page.checkin();
  assert.equal(page.data.abode.dew,3);
  assert.equal(page.data.summary.xp,1);
  assert.equal((await S.load()).rev,5);
});

test('a failed check-in preserves an empty profile and a delayed purchase cannot spend on a different preview',async t=>{
  const page=await openPage(t,emptyProfile());
  page.changeTab(tap({tab:'abode'}));
  const write=wx.setStorageSync;
  wx.setStorageSync=()=>{throw Error('quota')};
  await page.checkin();
  assert.equal(page.data.abode.checked,false);
  assert.equal(page.data.abode.dew,0);
  assert.equal(page.data.canRestore,true);
  wx.setStorageSync=write;
  await page.checkin();
  assert.equal(page.data.canRestore,false);
  page.previewHome(tap({id:1}));
  let confirm;
  wx.showModal=options=>{confirm=options.success};
  const pending=page.useHome();
  page.changeTab(tap({tab:'tasks'}));
  confirm({confirm:true});
  await pending;
  assert.equal(page.data.abode.dew,1);
  assert.equal((await S.load()).rev,1);
});

test('a corrupted local abode is rejected without resetting the saved profile',async t=>{
  const page=await openPage(t,emptyProfile());
  const original={...emptyProfile(),rev:1,abode:{days:[10],home:3,owned:[],claimed:[]}};
  wx.setStorageSync('levi.cultivation.v03.local',original);
  await page.load();
  assert.match(page.data.error,/洞府/);
  assert.deepEqual(wx.getStorageSync('levi.cultivation.v03.local'),original);
});

test('cloud check-in follows the server midnight even when the phone is ahead',async t=>{
  const config=require('../miniprogram/config');
  const source=require.resolve('../miniprogram/lib/store');
  const original=require.cache[source],env=config.cloudEnv;
  try{
    config.cloudEnv='test-env';
    delete require.cache[source];
    let cloudState=E.init('1234567890abcdef',480,sunday-2000);
    const page=await openPage(t);
    wx.cloud={async callFunction({data}){
      const serverTime=Date.now()-2000;
      if(data.op==='get')return {result:{ok:true,state:cloudState,serverTime}};
      const r=E.transition(cloudState,data.action,serverTime);
      cloudState=r.state;
      return {result:{ok:true,...r,serverTime}};
    }};
    t.mock.timers.tick(2000);
    await page.load();
    page.changeTab(tap({tab:'abode'}));
    assert.equal(page.data.today,'2026-12-13');
    await page.checkin();
    assert.equal(page.data.abode.checked,true);
    assert.equal(page.data.abode.week[6].signed,true);
    t.mock.timers.tick(500);
    assert.equal(page.data.today,'2026-12-14');
    assert.equal(page.data.abode.checked,false);
    await page.checkin();
    assert.equal(page.data.abode.dew,2);
  }finally{
    config.cloudEnv=env;
    require.cache[source]=original;
  }
});

test('reading the calendar, stats and collection is isolated from the task picker, storage and BLE',async t=>{
  const previous='2026-11-29', start=sunday-14*86400000;
  const init=E.init('0123456789abcdef',480,start);
  const created=E.transition(init,{...task,start:previous},start).state;
  const initial=E.transition(created,{type:'complete',taskId:'t1',date:previous},start).state;
  const page=await openPage(t,initial);
  page.verified=true;
  page.data.connected=true;
  page.lastSyncedRev=initial.rev;
  page.syncState=()=>assert.fail('reading the journal must not write to the device');
  page.setDate({detail:{value:'2026-12-18'}});
  page.changeTab(tap({tab:'history'}));
  assert.equal(page.data.journal.date,'2026-12-13');
  assert.equal(page.data.journal.total.xp,1);
  page.pickMonth({detail:{value:'2026-11'}});
  page.selectDay(tap({day:E.parseDay(previous)}));
  assert.equal(page.data.story.done,false);
  assert.equal(page.data.journal.detail.rows[0].title,'Walk');
  page.journalTab(tap({mode:'stats'}));
  assert.equal(page.data.journal.practices[0].count,1);
  page.journalTab(tap({mode:'book'}));
  assert.equal(page.data.book.pendingCount,1);
  page.journalTab(tap({mode:'logs'}));
  assert.equal(page.data.logs.length,1);
  t.mock.timers.tick(1000);
  assert.equal(page.data.date,'2026-12-18');
  assert.equal(page.data.journal.date,previous);
  assert.deepEqual(await S.load(),initial);
});

test('an encounter choice only appears after a successful save and cannot be awarded twice',async t=>{
  const page=await openPage(t);
  assert.equal(page.data.pet.mood,'calm');
  await page.complete(tap({id:'t1',date:page.data.today}));
  const saved=await S.load(),day=E.parseDay(page.data.today);
  assert.equal(page.data.pet.mood,'glad');
  page.changeTab(tap({tab:'history',story:true}));
  assert.equal(page.data.journalMode,'book');
  assert.equal(page.data.story.day,day);
  const choose=tap({day,choice:0});
  const write=wx.setStorageSync;
  wx.setStorageSync=()=>{throw Error('quota')};
  await page.chooseStory(choose);
  assert.equal(page.data.story.done,false);
  assert.equal(page.data.scene.charm,-1);
  assert.deepEqual(await S.load(),saved);
  wx.setStorageSync=write;
  await Promise.all([page.chooseStory(choose),page.chooseStory(tap({day,choice:1}))]);
  assert.equal(page.data.story.done,true);
  assert.equal(page.data.book.count,1);
  assert.equal(page.data.book.pendingCount,0);
  assert.equal(page.data.scene.charm,page.data.story.id);
  assert.equal(page.data.pet.mood,'excited');
  assert.equal(page.data.summary.xp,saved.xp);
  assert.equal(page.data.abode.dew,0);
  assert.equal((await S.load()).rev,saved.rev+1);
  page.changeTab(tap({tab:'fish'}));
  await page.load();
  assert.equal(page.data.scene.charm,E.encounterIndex(saved.id,day));
  assert.equal(page.data.scene.burstId,0);
  t.mock.timers.tick(500);
  assert.equal(page.data.pet.mood,'calm');
  assert.equal(page.data.scene.charm,-1);
  page.changeTab(tap({tab:'history'}));
  page.openStory(tap({day}));
  assert.equal(page.data.story.done,true);
  await page.chooseStory(tap({day,choice:1}));
  assert.equal((await S.load()).encounters[0].choice,0);
});

test('stale taps at midnight do not answer a different story and yesterday remains available',async t=>{
  const page=await openPage(t);
  const date=page.data.today,day=E.parseDay(date);
  await page.complete(tap({id:'t1',date}));
  page.changeTab(tap({tab:'history',story:true}));
  t.mock.timers.setTime(sunday+1000);
  await page.chooseStory(tap({day,choice:0}));
  assert.equal(page.data.story,null);
  assert.equal((await S.load()).encounters,undefined);
  await page.complete(tap({id:'t1',date:page.data.today}));
  assert.equal(page.data.story.day,day+1);
  page.openStory(tap({day}));
  await page.chooseStory(tap({day,choice:1}));
  assert.equal(page.data.journal.date,date);
  assert.equal(page.data.story.done,true);
  assert.equal(page.data.scene.charm,-1);
  assert.equal(page.data.book.pendingCount,1);
  assert.equal(page.data.book.pending[0].day,day+1);
});

test('opening the book from an empty past day finds today and replays the chosen charm',async t=>{
  const page=await openPage(t);
  await page.complete(tap({id:'t1',date:page.data.today}));
  const day=E.parseDay(page.data.today);
  page.changeTab(tap({tab:'history',story:true}));
  await page.chooseStory(tap({day,choice:0}));
  page.journalTab(tap({mode:'calendar'}));
  page.selectDay(tap({day:day-1}));
  assert.equal(page.data.story,null);
  page.journalTab(tap({mode:'book'}));
  assert.equal(page.data.journal.date,page.data.today);
  assert.equal(page.data.story.done,true);
  assert.equal(page.data.storyScene.charm,page.data.story.id);
  t.mock.timers.tick(500);
  assert.equal(page.data.storyScene,null);
  page.openStory(tap({day}));
  assert.equal(page.data.storyScene.charm,page.data.story.id);
  assert.equal(page.data.scene.charm,-1);
  assert.equal((await S.load()).encounters.length,1);
});

test('late pagination and reply taps are ignored after changing journal views',async t=>{
  const page=await openPage(t);
  await page.complete(tap({id:'t1',date:page.data.today}));
  const saved=await S.load();
  page.changeTab(tap({tab:'history',story:true}));
  page.journalTab(tap({mode:'stats'}));
  page.turnPage(tap({list:'book',step:1}));
  await page.chooseStory(tap({day:E.parseDay(page.data.today),choice:1}));
  assert.deepEqual(await S.load(),saved);
  assert.equal(page.data.journalMode,'stats');
});

const shop=tap({tab:'abode',shop:true});

test('naming is free, survives reload and rules out an empty-profile restore',async t=>{
  const page=await openPage(t,emptyProfile());
  page.changeTab(shop);
  assert.equal(page.data.canRestore,true);
  page.editName({detail:{value:' 望舒 '}});
  await page.saveName();
  assert.equal(page.data.treasury.name,'望舒');
  assert.equal(page.data.nameDraft,'望舒');
  assert.equal(page.data.canRestore,false);
  await page.saveName();
  page.editName({detail:{value:'<鱼>'}});
  await page.saveName();
  assert.ok(page.data.error);
  assert.equal(page.data.treasury.name,'望舒');
  await page.load();
  page.changeTab(shop);
  assert.equal(page.data.nameDraft,'望舒');
  assert.equal(page.data.treasury.stones,0);
  assert.equal((await S.load()).rev,1);
});

test('shop previews and insufficient funds leave the profile and BLE untouched',async t=>{
  const page=await openPage(t);
  const saved=await S.load();
  page.queueSync=()=>assert.fail('a preview must not sync');
  page.changeTab(tap({tab:'abode'}));
  page.previewHome(tap({id:2}));
  page.changeTab(shop);
  assert.equal(page.data.scene.home,0);
  page.previewRelic(tap({id:5}));
  assert.equal(page.data.scene.preview,true);
  assert.equal(page.data.scene.relic,5);
  wx.showModal=()=>assert.fail('insufficient funds');
  await page.useRelic(tap({id:5}));
  page.changeTab(tap({tab:'fish'}));
  assert.equal(page.data.scene.preview,false);
  assert.equal(page.data.scene.relic,0);
  assert.deepEqual(await S.load(),saved);
});

test('buying once, unequipping and equipping again do not consume cultivation, dew or charms',async t=>{
  const page=await openPage(t);
  await page.complete(tap({id:'t1',date:page.data.today}));
  await page.action({type:'encounter',day:E.parseDay(page.data.today),choice:0});
  await page.action({type:'checkin'});
  const saved=await S.load();
  const charm=page.data.scene.charm;
  const first=tap({id:1});
  page.changeTab(shop);
  page.previewRelic(first);
  wx.showModal=options=>options.success({confirm:false});
  await page.useRelic(first);
  assert.deepEqual(await S.load(),saved);
  let prompts=0;
  wx.showModal=options=>{prompts++;options.success({confirm:true});};
  await Promise.all([page.useRelic(first),page.useRelic(first)]);
  await page.useRelic(first);
  assert.equal(page.data.treasury.stones,0);
  assert.equal(page.data.abode.dew,1);
  assert.equal(page.data.summary.xp,1);
  assert.equal(page.data.scene.charm,charm);
  assert.equal(page.data.scene.preview,false);
  assert.equal(page.data.worn.id,1);
  await page.useRelic(tap({id:0}));
  assert.equal(page.data.scene.relic,0);
  assert.equal(page.data.worn,null);
  page.previewRelic(first);
  await page.useRelic(first);
  assert.equal(prompts,1);
  page.changeTab(tap({tab:'fish'}));
  page.inspectRealm(tap({realm:7}));
  assert.equal(page.data.scene.relic,0);
  page.returnToFish();
  assert.equal(page.data.scene.relic,1);
  await page.load();
  assert.equal(page.data.scene.relic,1);
  assert.equal((await S.load()).rev,saved.rev+3);
});

test('a stale modal or failed storage write cannot equip a trial or charge stones',async t=>{
  const page=await openPage(t);
  await page.complete(tap({id:'t1',date:page.data.today}));
  const saved=await S.load(),first=tap({id:1});
  page.changeTab(shop);
  for(const leave of [()=>page.previewRelic(tap({id:2})),()=>page.changeTab(tap({tab:'abode'})),()=>page.onHide()]){
    page.previewRelic(first);
    let answer;
    wx.showModal=options=>{answer=options.success;};
    const pending=page.useRelic(first);
    leave();
    page.onShow();
    page.changeTab(shop);
    page.previewRelic(first);
    answer({confirm:true});
    await pending;
    assert.deepEqual(await S.load(),saved);
  }
  wx.showModal=options=>options.success({confirm:true});
  wx.setStorageSync=()=>{throw Error('quota');};
  await page.useRelic(first);
  assert.equal(page.data.treasury.stones,1);
  assert.equal(page.data.worn,null);
  assert.equal(page.data.scene.preview,true);
  assert.deepEqual(await S.load(),saved);
});

test('personal records follow midnight and the start of the week without changing selected dates or syncing',async t=>{
  const page=await openPage(t);
  await page.complete(tap({id:'t1',date:page.data.today}));
  const saved=await S.load();
  page.queueSync=()=>assert.fail('reading personal records cannot sync');
  page.changeTab(tap({tab:'history'}));
  page.selectDay(tap({day:E.parseDay('2026-12-12')}));
  page.journalTab(tap({mode:'ranks'}));
  assert.equal(page.data.ranking.current.xp,1);
  page.rankPeriod(tap({period:'week'}));
  assert.equal(page.data.ranking.current.rank,1);
  t.mock.timers.tick(500);
  assert.equal(page.data.ranking.current,null);
  assert.equal(page.data.ranking.rows[0].count,1);
  page.rankPeriod(tap({period:'month'}));
  page.rankPeriod(tap({period:'invalid'}));
  assert.equal(page.data.period,'month');
  assert.equal(page.data.ranking.current.xp,1);
  assert.equal(page.data.journal.date,'2026-12-12');
  assert.deepEqual(await S.load(),saved);
});

test('a stale shop refreshes a saved name but preserves a deliberate edit',async t=>{
  const page=await openPage(t);
  await page.complete(tap({id:'t1',date:page.data.today}));
  await page.action({type:'rename',name:'春水'});
  page.changeTab(shop);
  page.previewRelic(tap({id:1}));
  wx.showModal=options=>options.success({confirm:true});
  for(const name of ['夏雨','秋月']){
    const next=await S.apply(await S.load(),{type:'rename',name});
    await page.useRelic(tap({id:1}));
    assert.deepEqual(page.state,next.state);
    assert.equal(page.data.treasury.name,name);
    assert.equal(page.data.nameDraft,name==='夏雨'?name:'冬雪');
    assert.equal(page.data.treasury.stones,1);
    page.editName({detail:{value:'冬雪'}});
  }
  page.endTrial();
  assert.equal(page.data.scene.relic,0);
  assert.equal(page.data.offer,null);
  page.editName({detail:{value:'   '}});
  await page.saveName();
  assert.match(page.data.error,/名字/);
  assert.equal((await S.load()).gear.name,'秋月');
});
