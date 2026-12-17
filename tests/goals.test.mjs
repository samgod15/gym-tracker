import assert from 'node:assert/strict';
import * as G from '../js/goals.js';
import * as calc from '../js/calc.js';

let n = 0;
const test = (name, fn) => { fn(); n++; };
const DAY = 86400000;
const NOW = new Date(2026, 11, 16, 12).getTime(); // Wed
const ex = { id: 'lp', name: 'Leg press', loadType: 'total' };
const series = (pts) => () => ({ metric: { key: 'e1rm' }, unit: 'lb', points: pts });
const pts = [[50, 300], [40, 310], [30, 320], [20, 330], [10, 340], [3, 345]].map(([d, y]) => ({ x: NOW - d * DAY, y }));

test('lift goal: progress, eta from recent trend', () => {
  const g = { type: 'lift', exerciseId: 'lp', weight: 340, reps: 8, target: calc.e1rm(340, 8), start: 300, createdAt: NOW - 60 * DAY };
  const st = G.goalStatus(g, { exercises: new Map([['lp', ex]]), series: series(pts), bodyweight: [], workouts: [], now: NOW });
  assert.equal(st.current, 345);
  assert.ok(st.pct > 0.3 && st.pct < 0.4, String(st.pct));
  assert.ok(st.eta > NOW, 'eta in the future');
  assert.match(st.setText, /340 lb × 8/);
  assert.equal(st.done, false);
});

test('lift goal reached', () => {
  const g = { type: 'lift', exerciseId: 'lp', weight: 300, reps: 3, target: calc.e1rm(300, 3), start: 300, createdAt: NOW - 60 * DAY };
  assert.equal(G.goalStatus(g, { exercises: new Map([['lp', ex]]), series: series(pts), bodyweight: [], workouts: [], now: NOW }).done, true);
});

test('bodyweight goal: down is progress when cutting', () => {
  const bw = [{ date: '2026-12-15', weight: 176 }, { date: '2026-12-08', weight: 177.5 }, { date: '2026-12-01', weight: 179 }, { date: '2026-11-24', weight: 180 }];
  const st = G.goalStatus({ type: 'bodyweight', target: 170, start: 180, createdAt: NOW - 30 * DAY }, { bodyweight: bw, workouts: [], weeklyRate: () => -1.3, now: NOW });
  assert.equal(st.pct, 0.4);
  assert.ok(st.eta > NOW);
});

test('frequency goal: this week, streak, average', () => {
  const w = (daysAgo) => ({ startedAt: NOW - daysAgo * DAY, endedAt: NOW - daysAgo * DAY + 3600000 });
  // this week (Mon 14th..): 2 workouts; previous 3 weeks 4 each
  const ws = [w(1), w(2), ...[3, 4, 5, 6, 10, 11, 12, 13, 17, 18, 19, 20].map(w)];
  const st = G.goalStatus({ type: 'frequency', target: 4 }, { workouts: ws, now: NOW });
  assert.equal(st.thisWeek, 2);
  assert.equal(st.streak, 3);
  assert.equal(st.current, 3);
});

test('weekly counts and inverse Epley', () => {
  assert.equal(G.weeklyCounts([{ startedAt: NOW, endedAt: NOW }], 4, NOW).at(-1).count, 1);
  assert.equal(G.weightFor(calc.e1rm(225, 8), 8), 225);
});

test('suggestions: lift, frequency, no duplicates', () => {
  const s = G.suggestGoals([], { exercises: new Map([['lp', ex]]), series: series(pts), mainLifts: [ex], bodyweight: [], workouts: [], profile: {}, now: NOW });
  assert.equal(s[0].type, 'lift'); assert.equal(s.at(-1).type, 'frequency');
  assert.ok(s[0].target > 345);
  const s2 = G.suggestGoals([{ type: 'lift', exerciseId: 'lp' }, { type: 'frequency', target: 4 }], { exercises: new Map([['lp', ex]]), series: series(pts), mainLifts: [ex], bodyweight: [], workouts: [], profile: {}, now: NOW });
  assert.equal(s2.length, 0);
});

console.log(`${n} tests passed`);
