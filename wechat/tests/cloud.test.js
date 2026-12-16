'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const Module = require('node:module');

function fakeCloud(t) {
  const docs = new Map();
  const sdk = {
    init() {},
    database: () => ({runTransaction}),
    getWXContext: () => identity
  };
  let identity = {APPID:'app', OPENID:'account-a'};
  let failBeforeCommit = false;
  async function runTransaction(callback) {
    const pending = new Map();
    const result = await callback({
      collection(name) {
        assert.equal(name, 'levi_profiles');
        return {doc: id => ({
          async get() { return {data:structuredClone(docs.get(id) ?? null)}; },
          async set({data}) { pending.set(id, structuredClone(data)); }
        })};
      }
    });
    if (failBeforeCommit) {
      failBeforeCommit = false;
      throw Error('simulated transaction abort');
    }
    for (const [id, data] of pending) docs.set(id, data);
    return result;
  }
  const filename = require.resolve('../cloudfunctions/cultivation/index');
  const original = Module._load;
  Module._load = function(name, ...args) {
    return name === 'wx-server-sdk' ? sdk : original.call(this, name, ...args);
  };
  let main;
  try {
    ({main} = require(filename));
  } finally {
    Module._load = original;
  }
  t.after(() => { delete require.cache[filename]; });
  return {
    main, docs,
    identity(next) { identity = next; },
    failNextTransaction() { failBeforeCommit = true; }
  };
}

const get = {op:'get', offset:480};
const action = {op:'action', expectedRev:0, action:{type:'practice', practice:3}};

test('first read creates one archive and subsequent reads keep it', async t => {
  const {main, docs} = fakeCloud(t);
  assert.equal((await main(action)).ok, false);
  const initial = await main(get);
  assert.equal(initial.ok, true);
  assert.equal(initial.state.xp, 0);
  assert.deepEqual((await main(get)).state, initial.state);
  assert.equal(docs.size, 1);
});

test('aborted transaction preserves state and stale revisions return the authoritative copy', async t => {
  const {main, failNextTransaction} = fakeCloud(t);
  const initial = await main(get);
  failNextTransaction();
  assert.equal((await main(action)).ok, false);
  assert.deepEqual((await main(get)).state, initial.state);
  const committed = await main(action);
  assert.equal(committed.state.rev, 1);
  assert.equal(committed.state.practice, 3);
  const stale = await main(action);
  assert.equal(stale.ok, false);
  assert.deepEqual(stale.state, committed.state);
});

test('identity comes from the runtime context and isolates both account and app', async t => {
  const {main, identity, docs} = fakeCloud(t);
  const original = await main(get);
  await main(action);
  identity({APPID:'app', OPENID:'account-b'});
  const otherAccount = await main({...get, OPENID:'account-a'});
  assert.notEqual(otherAccount.state.id, original.state.id);
  assert.equal(otherAccount.state.rev, 0);
  identity({APPID:'other-app', OPENID:'account-a'});
  const otherApp = await main(get);
  assert.notEqual(otherApp.state.id, original.state.id);
  identity({APPID:'app'});
  assert.equal((await main({...get, OPENID:'account-a'})).ok, false);
  assert.equal(docs.size, 3);
});

test('abode actions use server time and a transaction, even if a client replays a purchase', async t => {
  const {main, failNextTransaction}=fakeCloud(t);
  const now=Date.parse('2026-12-15T23:59:59.900+08:00');
  t.mock.timers.enable({apis:['Date'],now});
  await main(get);
  const run=(expectedRev,action)=>main({op:'action',expectedRev,action});
  const sign={type:'checkin',time:now+86400000,dew:20};
  const first=await run(0,sign);
  assert.equal(first.ok,true);
  assert.equal(first.serverTime,now);
  assert.equal(first.state.abode.days.length,1);
  assert.deepEqual((await run(1,sign)).state,first.state);
  const buy={type:'home',id:1};
  failNextTransaction();
  assert.equal((await run(1,buy)).ok,false);
  assert.deepEqual((await main(get)).state,first.state);
  const bought=await run(1,buy);
  assert.deepEqual(bought.state.abode.owned,[1]);
  assert.equal((await run(1,buy)).ok,false);
  assert.deepEqual((await run(2,buy)).state,bought.state);
  t.mock.timers.tick(100);
  assert.equal((await run(2,sign)).state.abode.days.length,2);
});

test('cloud encounter choices require an eligible log and commit exactly once',async t=>{
  const {main,failNextTransaction}=fakeCloud(t);
  const now=Date.parse('2026-12-15T23:59:59.900+08:00');
  t.mock.timers.enable({apis:['Date'],now});
  const run=(expectedRev,action)=>main({op:'action',expectedRev,action});
  const day=Math.floor((now+480*60000)/86400000);
  const pick={type:'encounter',day,choice:1,valid:true,seq:99,reward:8};
  await main(get);
  assert.equal((await run(0,pick)).ok,false);
  await run(0,{type:'create',title:'阅读',repeat:'once',category:1,kind:'normal',
    due:1440,start:'2026-12-15'});
  const work=await run(1,{type:'complete',taskId:'t1',date:'2026-12-15'});
  t.mock.timers.tick(100);
  failNextTransaction();
  assert.equal((await run(2,pick)).ok,false);
  assert.deepEqual((await main(get)).state,work.state);
  const first=await run(2,pick);
  assert.equal(first.ok,true);
  assert.equal(first.state.xp,1);
  assert.deepEqual(first.state.encounters,[{day,choice:1,seq:3,at:now+100}]);
  assert.equal((await run(2,pick)).ok,false);
  const retry=await run(3,{...pick,choice:0});
  assert.equal(retry.result.code,'duplicate');
  assert.deepEqual(retry.state,first.state);
});

test('cloud equipment purchases and renames cannot use client balances or overwrite another client',async t=>{
  const {main,failNextTransaction}=fakeCloud(t);
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-16T09:00:00+08:00')});
  const run=(expectedRev,action)=>main({op:'action',expectedRev,action});
  const buy={type:'equip',id:1,stones:999,cost:0,owned:[1]};
  const rename={type:'rename',name:' 流光 '};
  await main(get);
  assert.equal((await run(0,buy)).ok,false);
  await run(0,{type:'create',title:'读书',repeat:'once',category:1,kind:'normal',
    due:1440,start:'2026-12-16'});
  const earned=await run(1,{type:'complete',taskId:'t1',date:'2026-12-16'});
  failNextTransaction();
  assert.equal((await run(2,buy)).ok,false);
  assert.deepEqual((await main(get)).state,earned.state);
  const paid=await run(2,buy);
  assert.equal(paid.ok,true);
  assert.equal(paid.state.xp,1);
  assert.deepEqual(paid.state.gear,{name:'',owned:[1],equipped:1});
  assert.equal((await run(2,rename)).ok,false);
  assert.equal((await run(3,buy)).result.code,'duplicate');
  const named=await run(3,rename);
  assert.deepEqual(named.state.gear,{name:'流光',owned:[1],equipped:1});
  const stale=await run(3,{type:'equip',id:0});
  assert.equal(stale.ok,false);
  assert.deepEqual(stale.state,named.state);
  assert.deepEqual((await main(get)).state,named.state);
});
