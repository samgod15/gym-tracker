import assert from 'node:assert/strict';
import { zoneFor, kindOf } from '../js/zones.js';

let n = 0;
const test = (name, fn) => { fn(); n++; };
const E = (name, loadType = 'total', extra = {}) => ({ id: name, name, loadType, ...extra });
const DAY = 86400000;
const hist = (ex, sessions) => sessions.map(([daysAgo, w, r], i) => ({ at: Date.now() - daysAgo * DAY, entry: { exerciseId: ex.id, sets: [{ type: 'work', done: true, weight: w, reps: r }] } }));

test('kinds', () => {
  assert.equal(kindOf(E('Leg press', 'plates')), 'stable');
  assert.equal(kindOf(E('Romanian deadlift (barbell)', 'plates')), 'free');
  assert.equal(kindOf(E('Lat pulldown')), 'mid');
  assert.equal(kindOf(E('Seated leg curl', 'stack')), 'iso-big');
  assert.equal(kindOf(E('Cable lateral raise', 'stack')), 'iso-small');
  assert.equal(kindOf(E('Incline DB curl', 'dumbbell')), 'iso-small');
  assert.equal(kindOf(E('Incline DB press', 'dumbbell')), 'stable');
  assert.equal(kindOf(E('Zone 2', 'cardio')), null);
});

test('base zones for an experienced lifter', () => {
  const p = { profile: { experience: 'long' } };
  assert.equal(zoneFor(E('Leg press', 'plates'), p).zone, 'heavy');
  assert.equal(zoneFor(E('Lat pulldown'), p).zone, 'moderate');
  assert.equal(zoneFor(E('Cable lateral raise', 'stack'), p).zone, 'light');
});

test('beginners learn free-weight lifts at moderate', () => {
  const z = zoneFor(E('Romanian deadlift (barbell)', 'plates'), { profile: { experience: 'new' } });
  assert.equal(z.zone, 'moderate');
  assert.equal(zoneFor(E('Leg press', 'plates'), { profile: { experience: 'new' } }).zone, 'heavy');
  // no experience answer: falls back to how many workouts are logged
  assert.equal(zoneFor(E('Romanian deadlift (barbell)', 'plates'), { workoutsLogged: 40 }).zone, 'heavy');
});

test('sore joints move lifts that load them one step lighter', () => {
  const p = { profile: { experience: 'long', joints: ['shoulders'] } };
  assert.equal(zoneFor(E('Incline DB press', 'dumbbell'), p).zone, 'moderate');
  assert.equal(zoneFor(E('Leg press', 'plates'), p).zone, 'heavy');
  assert.match(zoneFor(E('Incline DB press', 'dumbbell'), p).reasons.join(' '), /shoulders/);
  assert.equal(zoneFor(E('Leg press', 'plates'), { profile: { experience: 'long', joints: ['knees'] } }).zone, 'moderate');
});

test('plan, routine and your own pick win', () => {
  const ex = E('Cable lateral raise', 'stack');
  const plan = zoneFor(ex, { fixedReps: '6–8', fixedBy: 'plan' });
  assert.deepEqual([plan.zone, plan.source, plan.reps], ['heavy', 'plan', '6–8']);
  assert.equal(zoneFor({ ...ex, zone: 'moderate' }, { fixedReps: '6–8', fixedBy: 'plan' }).source, 'you');
  assert.equal(zoneFor(ex, { fixedReps: '6–8', fixedBy: null }).zone, 'light'); // starter routine reps don't override
});

test('a 3+ week stall switches the rep range', () => {
  const ex = E('Leg press', 'total');
  const h = hist(ex, [[1, 300, 6], [5, 300, 6], [9, 300, 6], [14, 300, 7], [19, 290, 6], [26, 280, 6]]);
  const z = zoneFor(ex, { profile: { experience: 'long' }, hist: h });
  assert.equal(z.zone, 'moderate');
  assert.match(z.reasons.at(-1), /No new best/);
  const climbing = hist(ex, [[1, 320, 6], [5, 310, 6], [9, 300, 6], [14, 300, 6], [19, 290, 6], [26, 280, 6]]);
  assert.equal(zoneFor(E('Leg press', 'total'), { profile: { experience: 'long' }, hist: climbing }).zone, 'heavy');
});

console.log(`${n} tests passed`);
