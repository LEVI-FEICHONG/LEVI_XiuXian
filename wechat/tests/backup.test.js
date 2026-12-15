'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const E = require('../miniprogram/lib/engine');
const {parseBackup} = require('../miniprogram/lib/backup');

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
