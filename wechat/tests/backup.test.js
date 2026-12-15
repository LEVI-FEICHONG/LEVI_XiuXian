'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const E = require('../miniprogram/lib/engine');
const {parseBackup, validateAbode} = require('../miniprogram/lib/backup');

const start = Date.parse('2026-01-05T09:00:00+08:00');
const day = 86400000;
const fresh = () => E.init('0123456789abcdef', 480, start);
const restore = s => parseBackup(JSON.stringify(s));
const step = (s, action, i) => E.transition(s, action, start + i * day).state;
const date = i => E.dateText(E.localDay(start + i * day, 480));
const add = (s, i, kind = 'normal', project = '') => step(s, {
  type:'create', title:'练习', criterion:'读一章', category:1, kind,
  repeat:project ? 'once' : 'daily', start:date(i), due:1440, project
}, i);
const done = (s, taskId, i, dueDay = i) =>
  step(s, {type:'complete', taskId, date:date(dueDay)}, i);

function rejectEdits(s, edits) {
  for (const change of edits) {
    const changed = structuredClone(s);
    change(changed);
    assert.throws(() => restore(changed), Error, String(change));
  }
}

test('old exports keep same-day archives, late entries and duplicate protection', () => {
  assert.deepEqual(restore(fresh()), fresh());
  let s = add(fresh(), 0);
  s = done(s, 't1', 0);
  s = done(s, 't1', 2);
  s = step(s, {type:'archive',taskId:'t1'}, 2);
  s = done(s, 't1', 3, 1);
  const loaded = restore(s);
  assert.deepEqual(loaded, s);
  assert.equal(done(loaded, 't1', 4, 0).xp, 2);
  assert.equal(add(loaded, 4).tasks.at(-1).id, 't6');
});

test('only active plans count towards the import limit', () => {
  let s = add(fresh(), 0);
  s = step(s, {type:'archive',taskId:'t1'}, 0);
  for (let i = 0; i < 250; i++) s = add(s, 0);
  assert.deepEqual(restore(s), s);
  rejectEdits(s, [v => { v.tasks[0].archived = null; }]);
});

test('a full exported journey keeps project changes and previously earned breakthroughs', () => {
  let s = add(add(add(add(fresh(), 0, 'major'), 0), 0), 0);
  let projectStart;
  for (let i = 0; i < 230 && s.realm < 7; i++) {
    const c = s.challenge;
    if (c && [4,5].includes(c.target)) {
      if (!c.project) {
        s = step(s, {type:'project',project:'甲'}, i);
        s = step(s, {type:'project',project:'乙'}, i);
        projectStart = i;
        assert.deepEqual(restore(s), s);
      }
      const n = i - projectStart;
      if (n < 2 || n === (c.target === 4 ? 2 : 6)) {
        s = add(s, i, n === 6 ? 'major' : 'normal', '乙');
        s = done(s, s.tasks.at(-1).id, i);
      }
    }
    for (const id of ['t1','t2','t3','t4']) s = done(s, id, i);
    if (s.challenge && s.challenge.ready) {
      if (s.challenge.target === 3) {
        i += 10;
        s = done(s, 't2', i);
        assert.equal(E.summary(s).challenge.metrics.met, false);
      }
      if (s.challenge.target === 5) {
        s = add(s, i, 'normal', '乙');
        s = done(s, s.tasks.at(-1).id, i);
        assert.equal(E.summary(s).challenge.metrics.met, false);
      }
      s = step(restore(s), {type:'breakthrough'}, i);
    }
  }
  assert.equal(s.realm, 7);
  assert.deepEqual(restore(s), s);
});

test('invalid JSON, unsupported schemas, oversized data and unexpected fields are refused', () => {
  for (const text of [null, '', 'not JSON', 'null', '[]', '{"schema":1}']) {
    assert.throws(() => parseBackup(text));
  }
  const s = done(add(fresh(), 0), 't1', 0);
  rejectEdits(s, [
    v => { v.schema = 2; }, v => { v.ruleset = 4; }, v => { v.offset = 841; },
    v => { v.id = '0000000000000000'; }, v => { v.rev = -1; }, v => { v.lastTime--; },
    v => { v.secret = 'not part of an archive'; }, v => { v.tasks[0].extra = 1; },
    v => { v.log[0].key = ''; }, v => { v.tasks[0].criterion = 'x'.repeat(220000); },
    v => { delete v.practice; }, v => { v.mastery.push(0); }, v => { v.tasks = {}; }
  ]);
});

test('task identity, chronology, instance IDs and log metadata must agree', () => {
  const s = done(done(add(add(fresh(), 0), 0), 't1', 0), 't1', 1);
  rejectEdits(s, [
    v => { v.tasks[1].id = 't1'; }, v => { v.tasks[1].id = 't3'; },
    v => { v.tasks[0].createdAt++; }, v => { v.tasks[0].archived = v.log[0].day; },
    v => { v.tasks[0].due = 0; }, v => { v.tasks[0].repeat = 'weekly'; },
    v => { v.log[0].taskId = 't9'; }, v => { v.log[0].title = 'other'; },
    v => { v.log[0].id = 't1@000'; }, v => { v.log[0].valid = false; },
    v => { v.log[0].seq++; }, v => { v.log[1] = {...v.log[0], seq:4}; }
  ]);
});

test('no revision can be reused for an unrecorded change', () => {
  const s = done(add(fresh(), 0), 't1', 0);
  rejectEdits(s, [v => { v.lastTime++; }, v => { v.practice = 4; }]);
  const changed = step(s, {type:'practice',practice:4}, 1);
  assert.deepEqual(restore(changed), changed);
});

test('a forged reward is rejected even if XP and mastery totals have been adjusted', () => {
  let s = add(add(fresh(), 0, 'major'), 0, 'major');
  s = done(done(done(done(s, 't1', 0), 't2', 0), 't1', 1), 't1', 2);
  assert.deepEqual(restore(s), s);
  rejectEdits(s, [
    v => { v.xp++; }, v => { v.mastery[1]++; },
    v => { v.log[1].reward = 3; v.xp += 3; v.mastery[1]++; },
    v => { v.log[3].reward = 3; v.xp += 3; v.mastery[1]++; }
  ]);
});

test('the active challenge must match the XP threshold and post-activation completions', () => {
  let s = add(fresh(), 0);
  for (let i = 0; i < 8; i++) s = done(s, 't1', i);
  assert.deepEqual(restore(s), s);
  rejectEdits(s, [
    v => { v.realm = 2; }, v => { v.challenge = null; },
    v => { v.challenge.target = 2; }, v => { v.challenge.after--; },
    v => { v.challenge.project = '甲'; }, v => { v.challenge.ready = true; }
  ]);
  s = done(s, 't1', 8);
  rejectEdits(s, [v => { v.challenge.ready = false; }]);
});

test('an old save can claim rewards, check in on nonconsecutive days and switch homes', () => {
  let s = restore(done(add(fresh(), 0), 't1', 0));
  assert.equal(s.abode, undefined);
  s = step(s, {type:'claim', id:'first'}, 0);
  assert.deepEqual(restore(s), s);
  s = step(s, {type:'checkin'}, 0);
  s = step(s, {type:'home', id:1}, 0);
  for (const i of [1, 4, 8]) {
    s = step(s, {type:'checkin'}, i);
    s = done(s, 't1', i);
  }
  s = step(s, {type:'home', id:2}, 8);
  s = step(s, {type:'home', id:0}, 8);
  const loaded = restore(s);
  assert.deepEqual(loaded, s);
  assert.equal(E.abode(loaded, loaded.lastTime).dew, 0);
  assert.equal(E.abode(step(loaded, {type:'home', id:1}, 9), loaded.lastTime + day).dew, 0);
  rejectEdits(s, [v => { v.rev--; }]);
});

test('check-ins need distinct, chronological dates and available revisions', () => {
  let s = add(fresh(), 0);
  for (const i of [0, 2, 5]) s = step(s, {type:'checkin'}, i);
  assert.deepEqual(restore(s), s);
  rejectEdits(s, [
    v => { v.abode = null; }, v => { delete v.abode.home; }, v => { v.abode.dew = 42; },
    v => { v.abode.days = {}; }, v => { v.abode.days[0]--; },
    v => { v.abode.days[1] = v.abode.days[0]; }, v => { v.abode.days.reverse(); },
    v => { v.abode.days[2]++; }, v => { v.abode.days[1] += 0.5; },
    v => { v.rev--; }
  ]);
});

test('local midnight and later tasks preserve earlier check-ins', () => {
  const before = Date.parse('2026-01-05T23:59:59.999-03:30');
  const visit = {type:'checkin'};
  let s = E.init('0123456789abcdef', -210, before);
  s = E.transition(s, visit, before).state;
  s = E.transition(s, visit, before + 1).state;
  assert.deepEqual(restore(s), s);
  rejectEdits(s, [v => { v.lastTime--; }]);
  s = E.transition(s, {type:'create', title:'读书', category:1, kind:'normal',
    repeat:'daily', start:'2026-01-07', due:1440}, before + day + 1).state;
  assert.deepEqual(restore(s), s);
});

test('abode imports verify earned achievements, ownership and the derived balance', () => {
  const s = step(step(done(add(fresh(), 0), 't1', 0),
    {type:'claim', id:'first'}, 0), {type:'home', id:1}, 0);
  assert.deepEqual(restore(s), s);
  rejectEdits(s, [
    v => { v.abode.claimed = ['missing']; }, v => { v.abode.claimed = 'first'; },
    v => { v.abode.claimed.push('first'); v.rev++; },
    v => { v.abode.owned = [0]; v.abode.home = 0; },
    v => { v.abode.owned = ['1']; }, v => { v.abode.owned = [2]; v.abode.home = 2; },
    v => { v.abode.owned = [9]; v.abode.home = 9; },
    v => { v.abode.owned.push(1); v.rev++; },
    v => { v.abode.home = 2; }, v => { v.abode.home = '1'; },
    v => { v.rev--; }
  ]);
  const empty = step(fresh(), {type:'checkin'}, 0);
  rejectEdits(empty, [
    v => { v.abode.claimed.push('first'); v.rev++; },
    v => { v.abode.days = []; }
  ]);
});

test('local load can validate the same abode receipts without a full log replay', () => {
  const original = add(fresh(), 0);
  assert.equal(validateAbode(original), 0);
  const s = step(step(original, {type:'checkin'}, 0), {type:'home', id:1}, 1);
  assert.equal(validateAbode(s), 2);
  assert.throws(() => validateAbode({...s, rev:2}));
  assert.throws(() => validateAbode({...s, abode:{...s.abode, days:[s.abode.days[0] - 1]}}));
  assert.throws(() => validateAbode({...s, abode:{...s.abode, dew:1}}));
});
