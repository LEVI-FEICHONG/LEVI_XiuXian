'use strict';
const E = require('./engine');
const int = (n, low, high) => Number.isSafeInteger(n) && n >= low && n <= high;

function check(ok) {
  if (!ok) throw Error('档案数据不一致');
}

// 只接受导出格式的字段。任务和记录还要逐项比对引擎生成的值。
function fields(value, model, compare = true) {
  const keys = Object.keys(model);
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k =>
      Object.prototype.hasOwnProperty.call(value, k) && (!compare || value[k] === model[k])));
}

function checkChallenge(s, reached, events) {
  const c = s.challenge;
  if (!reached) return check(c === null);
  fields(c, {target:s.realm + 1, after:c.after, project:c.project, ready:c.ready});
  check(int(c.after, reached, s.rev) && typeof c.project === 'string' &&
    c.project === c.project.trim() && c.project.length <= 32);
  if (c.project) check([4,5].includes(c.target) && c.after > reached);
  if (c.after > reached) check(c.target > 1 && !events.some(([seq]) => seq === c.after));

  // 资格一旦达成会保留。滚动挑战按日期保留一条有效记录，优先保留重大事件。
  let rows = s.log.filter(e => e.valid && e.seq > c.after);
  const met = log => E.summary({...s,log}).challenge.metrics.met;
  if ([3,6,7].includes(c.target)) {
    const days = new Map();
    for (const e of rows) if (!days.has(e.day) || e.kind === 'major') days.set(e.day, e);
    rows = Array.from(days.values());
    return check(c.ready === rows.some((_, i) => met(rows.slice(Math.max(0, i - 27), i + 1))));
  }
  // 灵蛟挑战通过后，后续的普通里程碑不撤销已获得的资格。
  if (c.target === 5) {
    rows = rows.filter(e => e.once && e.project === c.project);
    while (rows.length && rows[rows.length - 1].kind !== 'major') rows.pop();
  }
  check(c.ready === met(rows));
}

function minimumRevisions(s, active) {
  const archived = s.tasks.length - active;
  return s.tasks.length + archived + s.log.length + s.realm + (s.practice ? 1 : 0) +
    (s.encounters ? s.encounters.length : 0);
}

function addEncounters(s, events) {
  if (s.encounters === undefined) return;
  check(Array.isArray(s.encounters) && s.encounters.length > 0 && s.encounters.length <= s.log.length);
  // 可补看往日奇遇。按决策版本排序，每天以第一条有效任务作为解锁凭证。
  const unlocked = new Map();
  for (const row of s.log) {
    if (row.valid === true && !unlocked.has(row.day)) unlocked.set(row.day, row);
  }
  let previous = 0;
  for (const e of s.encounters) {
    fields(e, {day:0, choice:0, seq:0, at:0}, false);
    const first = unlocked.get(e.day);
    check(first && int(e.seq, previous + 1, s.rev) && first.seq < e.seq);
    check(int(e.at, first.at, s.lastTime) && int(e.choice, 0, 1));
    check(int(e.day, E.localDay(0, s.offset), E.localDay(e.at, s.offset)));
    unlocked.delete(e.day);
    events.push([e.seq, e.at]);
    previous = e.seq;
  }
}

// 读档和恢复都要检查奇遇、签到、法宝与任务之间的版本及时间顺序。
function validateTimeline(s, events, active) {
  if (!events) {
    active = s.tasks.filter(t => t.archived === null).length;
    events = s.tasks.map(t => [Number(t.id.slice(1)), t.createdAt]);
    for (const row of s.log) events.push([row.seq, row.at]);
  }
  addEncounters(s, events);
  const minRev = minimumRevisions(s, active);
  check(active <= 250 && int(s.rev, minRev, 0xffffffff));
  events.sort((a,b) => a[0] - b[0]);
  events.forEach(([seq, at], i) => {
    check(seq === s.rev ? at === s.lastTime : at <= s.lastTime);
    if (i) check(seq > events[i - 1][0] && at >= events[i - 1][1]);
  });
  const reserved = s.gear === undefined ? null : new Set(events.map(([seq]) => seq));
  const changes = checkAbode(s, events, minRev, reserved);
  if (reserved) check(minRev + changes + checkGear(s, reserved) <= s.rev);
  return changes;
}

function checkGear(s, reserved) {
  fields(s.gear, {name:'', owned:[], equipped:0}, false);
  const {name, owned, equipped} = s.gear;
  check(Array.isArray(owned) && new Set(owned).size === owned.length);
  check(name === '' ? owned.length > 0 : E.validName(name));
  check(equipped === 0 || owned.includes(equipped));
  const view = E.treasury(s);
  check(int(view.stones, 0, 0xffffffff));
  const purchases = owned.map(id => view.items.find(item => item.id === id));
  check(purchases.every(Boolean));

  // 每次购买都必须在累计修为足够后占用一个空闲版本，卸下或重选也要占一个。
  let earned = 0, spent = 0, next = 0, seq = 0;
  function reserve() {
    do { seq++; } while (seq <= s.rev && reserved.has(seq));
    check(seq <= s.rev);
  }
  for (const e of s.log) {
    check(e.reward === 0 || (e.valid === true && e.reward === (e.kind === 'major' ? 3 : 1)));
    earned += e.reward;
    while (next < purchases.length && spent + purchases[next].cost <= earned) {
      spent += purchases[next++].cost;
      seq = Math.max(seq, e.seq);
      reserve();
    }
  }
  check(earned === s.xp && next === purchases.length);
  const switched = owned.length && equipped !== owned[owned.length - 1] ? 1 : 0;
  if (switched) reserve();
  return owned.length + switched + (name ? 1 : 0);
}

function checkAbode(s, events, minRev, reserved) {
  const a = s.abode;
  if (a === undefined) return 0;
  fields(a, {days:[], claimed:[], owned:[], home:0}, false);
  const {days, claimed, owned, home} = a;
  check(Array.isArray(days) && Array.isArray(claimed) && Array.isArray(owned));
  check(days.length + claimed.length > 0);
  // 买入时自动入住。当前住处若不是最后买入的，至少还切换过一次。
  const switched = owned.length && home !== owned[owned.length - 1] ? 1 : 0;
  const changes = days.length + claimed.length + owned.length + switched;
  check(int(s.rev, minRev + changes, 0xffffffff));

  // 签到没有单独记录版本号，在任务与完成记录之间按日期找最早可用的版本。
  const last = E.localDay(s.lastTime, s.offset);
  let earliest = E.localDay(0, s.offset), seq = 1, index = 0;
  for (const day of days) {
    check(int(day, earliest, last));
    earliest = day + 1;
    while (index < events.length) {
      const [n, at] = events[index];
      const date = E.localDay(at, s.offset);
      if (n > seq && date >= day) break;
      check(date <= day);
      seq = n + 1;
      index++;
    }
    check(seq < s.rev || (seq === s.rev && day === last));
    if (reserved) reserved.add(seq);
    seq++;
  }

  check(new Set(claimed).size === claimed.length && new Set(owned).size === owned.length);
  check(home === 0 || owned.includes(home));
  const view = E.abode(s, s.lastTime);
  check(claimed.every(id => view.achievements.some(item => item.id === id && item.met)));
  check(owned.every(id => id !== 0 && view.homes.some(item => item.id === id)));
  check(int(view.dew, 0, 0xffffffff));
  return changes;
}

function validate(s) {
  const base = E.init(s.id, s.offset, s.lastTime);
  const model = {...base};
  if (s.abode !== undefined) model.abode = s.abode;
  if (s.encounters !== undefined) model.encounters = s.encounters;
  if (s.gear !== undefined) model.gear = s.gear;
  fields(s, model, false);
  check(s.schema === base.schema && s.ruleset === base.ruleset && int(s.rev, 0, 0xffffffff));
  check(int(s.realm, 0, E.realms.length - 1) && int(s.practice, 0, E.practices.length - 1));
  check(Array.isArray(s.tasks) && Array.isArray(s.log) && s.log.length <= 10000);
  check(Array.isArray(s.mastery) && s.mastery.length === base.mastery.length);
  base.lastTime = 0;
  const tasks = new Map(), events = [];
  let previous = 0, active = 0;
  for (const t of s.tasks) {
    const seq = Number(t.id.slice(1));
    check(int(seq, previous + 1, s.rev));
    const action = {...t, type:'create', start:E.dateText(t.start)};
    const model = E.transition({...base, rev:seq - 1}, action, t.createdAt).state.tasks[0];
    if (t.archived === null) active++;
    else check(int(t.archived, E.localDay(t.createdAt, s.offset), E.localDay(s.lastTime, s.offset)));
    fields(t, {...model, archived:t.archived});
    tasks.set(t.id, t);
    events.push([seq, t.createdAt]);
    previous = seq;
  }
  const seen = new Set(), mastery = base.mastery.slice();
  let paid = [], xp = 0, reached = 0, previousTime = 0;
  previous = 0;
  for (const e of s.log) {
    const t = tasks.get(e.taskId);
    check(t && !seen.has(e.id) && int(e.seq, previous + 1, s.rev) && e.seq > Number(t.id.slice(1)));
    check(int(e.at, previousTime, s.lastTime) && e.day === E.localDay(e.at, s.offset));
    // 同一天可以先完成再停用。更早的任务在停用后仍可补记。
    const task = t.archived === e.day ? {...t, archived:null} : t;
    // 复用实际结算逻辑，仅传最近七天的获奖记录，避免每次复制整份档案。
    paid = paid.filter(row => row.day > e.day - 7);
    const state = {...base, rev:e.seq - 1, tasks:[task], log:paid};
    const action = {type:'complete', taskId:e.taskId, date:E.dateText(e.date)};
    const model = E.transition(state, action, e.at).state.log;
    fields(e, model[model.length - 1]);
    if (e.reward) {
      paid.push(e);
      mastery[e.category]++;
      xp += e.reward;
      if (!reached && xp >= E.thresholds[s.realm + 1]) reached = e.seq;
    }
    seen.add(e.id);
    events.push([e.seq, e.at]);
    previous = e.seq;
    previousTime = e.at;
  }
  check(xp === s.xp && xp >= E.thresholds[s.realm] && mastery.every((n,i) => n === s.mastery[i]));
  validateTimeline(s, events, active);
  checkChallenge(s, reached, events);
}

function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) throw Error('请先复制完整的档案');
  if (text.length * 3 > 650000) throw Error('备份超过本地档案容量');
  try {
    const s = JSON.parse(text);
    validate(s);
    return s;
  } catch (error) {
    throw Error('档案损坏或版本不支持，请检查备份');
  }
}
module.exports = {parseBackup, validateTimeline, validateAbode:validateTimeline};
