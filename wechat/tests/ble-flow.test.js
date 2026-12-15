'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const W = require('../miniprogram/lib/wire');
const {FishBLE} = require('../miniprogram/lib/ble');
const S = require('../miniprogram/lib/store');
const E = require('../miniprogram/lib/engine');
const vector = require('./wire-vector.json');

const key = W.unhex(vector.key);
const nonce = W.unhex(vector.nonce);
const previousNonce = new Uint8Array(16).fill(19);
const summary = W.unpack(W.unhex(vector.payload));

function fakeAdapter(t) {
  const handlers = new Map();
  const wx = {};
  for (const name of ['BluetoothDeviceFound', 'BLECharacteristicValueChange',
    'BLEConnectionStateChange', 'BluetoothAdapterStateChange']) {
    wx['on' + name] = handler => handlers.set(name, handler);
    wx['off' + name] = handler => {
      assert.equal(handlers.get(name), handler);
      handlers.delete(name);
    };
  }
  global.wx = wx;
  t.after(() => { delete global.wx; });
  return {
    wx,
    handlers,
    notify(uuid, value) {
      handlers.get('BLECharacteristicValueChange')({
        deviceId:'fish', serviceId:W.SERVICE, characteristicId:uuid, value:value.slice().buffer
      });
    }
  };
}

function fakeConnected(t) {
  const adapter = fakeAdapter(t);
  const ble = new FishBLE();
  const chars = Object.fromEntries([W.NONCE, W.BODY, W.AUTH, W.ACK].map(uuid => [uuid, {uuid}]));
  ble.conn = {deviceId:'fish', serviceId:W.SERVICE, chars};
  adapter.wx.readBLECharacteristicValue = options => {
    adapter.notify(W.NONCE, nonce);
    options.success();
  };
  return {ble, ...adapter};
}

function ack(challenge, body, status) {
  return W.concat(Uint8Array.of(status), W.ackTag(key, challenge, body, status));
}

test('a late ACK from an earlier attempt cannot consume the current ACK', async t => {
  const {ble, wx, notify} = fakeConnected(t);
  let body;
  wx.writeBLECharacteristicValue = options => {
    if (options.characteristicId === W.BODY) body = new Uint8Array(options.value);
    else {
      assert.deepEqual(new Uint8Array(options.value), W.tag(key, nonce, body));
      notify(W.ACK, ack(previousNonce, body, 0));
      notify(W.ACK, ack(nonce, body, 1));
    }
    options.success();
  };
  assert.deepEqual(await ble.sync(summary, vector.key), {status:1, rev:summary.rev});
  await ble.dispose();
});

test('disconnect cancels pending ACK and dispose removes the BLE handlers', async t => {
  const {ble, wx, handlers} = fakeConnected(t);
  wx.writeBLECharacteristicValue = options => {
    if (options.characteristicId === W.AUTH) {
      handlers.get('BLEConnectionStateChange')({deviceId:'fish', connected:false});
    }
    options.success();
  };
  await assert.rejects(ble.sync(summary, vector.key), /蓝牙已断开/);
  assert.equal(ble.pending, null);
  assert.equal(ble.busy, false);
  await ble.dispose();
  assert.equal(handlers.size, 0);
});

test('missing BLE response times out and releases the pending request', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const {ble, wx} = fakeConnected(t);
  wx.readBLECharacteristicValue = options => options.success();
  const rejected = assert.rejects(ble.sync(summary, vector.key), /设备响应超时/);
  t.mock.timers.tick(7000);
  await rejected;
  assert.equal(ble.pending, null);
  assert.equal(ble.busy, false);
  await ble.dispose();
});

test('local write failure preserves the previous revision and the same action can be retried', async t => {
  const {wx} = fakeAdapter(t);
  let saved = E.init('0123456789abcdef', 480, Date.now());
  wx.getStorageSync = () => JSON.parse(JSON.stringify(saved));
  wx.setStorageSync = () => { throw Error('disk full'); };
  const before = await S.load();
  const action = {type:'create', title:'Test task', kind:'normal', repeat:'once',
    category:0, start:E.dateText(E.localDay(Date.now(), 480)), due:1440};
  await assert.rejects(S.apply(before, action), /disk full/);
  assert.deepEqual(await S.load(), before);
  wx.setStorageSync = (_, value) => { saved = value; };
  const retry = await S.apply(before, action);
  assert.equal(retry.state.rev, before.rev + 1);
  assert.equal((await S.load()).tasks.length, 1);
});

function fakePage(t) {
  let definition;
  global.Page = page => { definition = page; };
  const source = require.resolve('../miniprogram/pages/index/index');
  delete require.cache[source];
  require(source);
  t.after(() => {
    delete global.Page;
    delete require.cache[source];
  });
  const page = {...definition, data:{...definition.data, connected:true}, alive:true,
    visible:true, verified:true, lastSyncedRev:0,
    state:{...E.init('0123456789abcdef', 480, Date.now()), rev:1}};
  page.setData = updates => Object.assign(page.data, updates);
  return page;
}

test('auto-sync survives a busy period with no further state change', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const page = fakePage(t);
  const synced = [];
  page.syncState = () => synced.push(page.state.rev);
  page.data.working = true;
  page.queueSync();
  t.mock.timers.tick(300);
  assert.deepEqual(synced, []);
  page.data.working = false;
  t.mock.timers.tick(300);
  assert.deepEqual(synced, [1]);
});

test('page hide cancels automatic work and unload disposes BLE', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const page = fakePage(t);
  page.syncState = () => assert.fail('hidden page attempted sync');
  let disposed = false;
  page.ble = {async dispose() { disposed = true; }};
  page.queueSync();
  page.onHide();
  t.mock.timers.tick(600);
  page.onUnload();
  assert.equal(disposed, true);
});

test('an ACK that never authenticates cannot report success', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const {ble, wx, notify} = fakeConnected(t);
  let body;
  let markAuth;
  const authWritten = new Promise(resolve => { markAuth = resolve; });
  wx.writeBLECharacteristicValue = options => {
    if (options.characteristicId === W.BODY) body = new Uint8Array(options.value);
    else {
      notify(W.ACK, ack(previousNonce, body, 0));
      markAuth();
    }
    options.success();
  };
  const rejected = assert.rejects(ble.sync(summary, vector.key), /设备回执认证失败/);
  await authWritten;
  t.mock.timers.tick(7000);
  await rejected;
  assert.equal(ble.pending, null);
  await ble.dispose();
});

test('normal and major tasks update an established sync from zero to four XP', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(Date, 'now', () => Date.parse('2026-12-12T12:00:00+08:00'));
  const {wx} = fakeAdapter(t);
  const storage = new Map();
  wx.getStorageSync = name => structuredClone(storage.get(name));
  wx.setStorageSync = (name, value) => storage.set(name, structuredClone(value));
  wx.showToast = () => {};
  const page = fakePage(t);
  await page.load();
  const sent = [];
  page.ble = {
    async sync(profile) {
      sent.push(profile);
      return {status:0, rev:profile.rev};
    }
  };
  await page.sync();
  const date = page.data.today;
  for (const kind of ['normal','major']) {
    const added = await page.action({type:'create', title:'Mock ' + kind, kind,
      category:1, due:1440, start:date, repeat:'once'});
    assert.equal(added, true);
    const taskId = page.state.tasks.at(-1).id;
    assert.equal(await page.action({type:'complete', taskId, date}), true);
    assert.equal(await page.action({type:'complete', taskId, date}), true);
  }
  t.mock.timers.tick(300);
  await Promise.resolve();
  assert.deepEqual(sent.map(item => item.xp), [0, 4]);
  assert.equal((await S.load()).xp, 4);
  assert.equal(page.lastSyncedRev, page.state.rev);
});

test('restarting a search reports the same nearby device again without duplicate rows', async t => {
  const {wx, handlers} = fakeAdapter(t);
  let searches = 0;
  let stops = 0;
  const ble = new FishBLE();
  const found = () => handlers.get('BluetoothDeviceFound')({
    devices:[{deviceId:'fish',localName:'LEVI',RSSI:-42}]
  });
  wx.openBluetoothAdapter = options => options.success();
  wx.closeBluetoothAdapter = options => options.success();
  wx.stopBluetoothDevicesDiscovery = options => { stops++; options.success(); };
  wx.startBluetoothDevicesDiscovery = options => {
    assert.deepEqual(options.services, [W.SERVICE]);
    searches++;
    if (searches === 1 || options.allowDuplicatesKey) {
      found();
      found();
    }
    options.success();
  };
  await ble.scan();
  assert.equal(ble.devices.length, 1);
  await ble.scan();
  assert.equal(stops, 1);
  assert.deepEqual(ble.devices, [{deviceId:'fish',name:'LEVI',rssi:-42}]);
  await ble.dispose();
});

test('search reports progress and an actionable empty result', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const {wx} = fakeAdapter(t);
  let current;
  const ble = new FishBLE(state => { current = state; });
  wx.openBluetoothAdapter = options => options.success();
  wx.closeBluetoothAdapter = options => options.success();
  wx.startBluetoothDevicesDiscovery = options => options.success();
  wx.stopBluetoothDevicesDiscovery = options => options.success();
  await ble.scan();
  assert.match(current.scanText, /正在搜索/);
  t.mock.timers.tick(15000);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(current.scanning, false);
  assert.match(current.scanText, /未找到 LEVI/);
  await ble.dispose();
});
