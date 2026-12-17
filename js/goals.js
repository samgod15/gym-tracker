// Goals: lift goals (weight × reps), bodyweight goals and workouts-per-week goals.
// Pure functions: the app passes in the data, so this is easy to test.
//
// A lift goal is stored as the weight × reps you want, plus the same thing as one number
// in the exercise's progress metric (est. 1RM for most lifts), so progress, ETA and charts work.

import * as calc from './calc.js';

const DAY = 86400000;
const WEEK = 7 * DAY;
const round5 = (n) => Math.round(n / 5) * 5;

/** Monday 00:00 of the week containing t (local time). */
export function weekStart(t) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7;
  return d.getTime() - dow * DAY;
}

/** Workouts per week for the last n weeks, oldest first: [{ start, count }]. */
export function weeklyCounts(workouts, n = 12, now = Date.now()) {
  const thisWeek = weekStart(now);
  const out = Array.from({ length: n }, (_, i) => ({ start: thisWeek - (n - 1 - i) * WEEK, count: 0 }));
  for (const w of workouts) {
    if (!w.endedAt) continue;
    const ws = weekStart(w.startedAt);
    const slot = out.find((b) => b.start === ws);
    if (slot) slot.count++;
  }
  return out;
}

/** The lift goal's target as one number in the exercise's progress metric. `weight` is in the unit the
 *  exercise is charted in (total lb, plates for unmarked stacks, or lbs of help for assisted machines). */
export function liftTargetValue(ex, metricKey, weight, reps) {
  if (metricKey === 'bestReps') return reps;
  const v = ex.loadType === 'assisted' ? calc.setLoad(ex, { weight }).value : weight;
  if (metricKey === 'e1rm') return calc.e1rm(v, reps);
  return v;
}

/** Weight for a set of `reps` that matches an est. 1RM (inverse Epley), rounded to 5. */
export function weightFor(e1rm, reps) { return round5(e1rm / (1 + reps / 30)); }

/** Simple least-squares slope (units per day) of points [{x, y}]. */
function slopePerDay(points) {
  if (points.length < 3) return null;
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  let num = 0, den = 0;
  for (const p of points) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
  return den ? (num / den) * DAY : null;
}

/**
 * Where a goal stands.
 * ctx: { exercises: Map, series(ex) -> { metric, unit, points }, bodyweight: [{date, weight}] newest first,
 *        workouts, weeklyRate(points) -> lb/week, now }
 * Returns { label, current, start, target, unit, pct (0..1), done, eta (ms | null), etaText, trendText, points }.
 */
export function goalStatus(g, ctx) {
  const now = ctx.now ?? Date.now();
  if (g.type === 'lift') {
    const ex = ctx.exercises.get(g.exerciseId);
    if (!ex) return null;
    const sr = ctx.series(ex);
    const pts = sr.points;
    const recent = pts.slice(-3).map((p) => p.y);
    const current = recent.length ? Math.max(...recent) : g.start ?? null;
    const start = g.start ?? (pts.find((p) => p.x >= g.createdAt) || pts[0])?.y ?? current;
    const target = g.target;
    const span = target - start;
    const pct = current === null ? 0 : span > 0 ? Math.max(0, Math.min(1, (current - start) / span)) : current >= target ? 1 : 0;
    const done = current !== null && current >= target - 1e-9;
    const slope = slopePerDay(pts.filter((p) => p.x >= now - 56 * DAY));
    let eta = null; let etaText; let trendText = null;
    if (done) etaText = 'Reached';
    else if (slope && slope > 0) {
      const days = (target - current) / slope;
      eta = now + days * DAY;
      etaText = days > 365 ? 'Over a year at this pace' : `At this pace: ${new Date(eta).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
      trendText = `${slope * 7 >= 0 ? '+' : ''}${calc.fmtNum(Math.round(slope * 7 * 10) / 10)} ${sr.unit}/week lately`;
    } else etaText = pts.length < 3 ? 'Log a few more sessions for an estimate' : 'Flat lately: follow the next step below';
    const setText = sr.metric.key === 'bestReps' ? `${g.reps} reps` : `${calc.fmtNum(g.weight)}${ex.loadType === 'assisted' ? ' lb assist' : ex.loadType === 'stack' && !ex.lbsPerPlate ? ' plates' : ' lb'}${ex.loadType === 'dumbbell' ? ' ea' : ''} × ${g.reps}`;
    return { kind: 'lift', ex, label: ex.name, setText, current, start, target, unit: sr.unit, metric: sr.metric, pct, done, eta, etaText, trendText, points: pts };
  }
  if (g.type === 'bodyweight') {
    const current = ctx.bodyweight[0]?.weight ?? null;
    const start = g.start ?? current;
    const target = g.target;
    const dir = Math.sign(target - start) || 1;
    const pct = current === null || start === target ? 0 : Math.max(0, Math.min(1, (current - start) / (target - start)));
    const done = current !== null && (dir < 0 ? current <= target : current >= target);
    const rate = ctx.weeklyRate ? ctx.weeklyRate([...ctx.bodyweight].reverse()) : null;
    let eta = null; let etaText;
    if (done) etaText = 'Reached';
    else if (rate && Math.sign(rate) === dir) { const weeks = Math.abs((target - current) / rate); eta = now + weeks * WEEK; etaText = weeks > 52 ? 'Over a year at this pace' : `At this pace: ${new Date(eta).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`; }
    else etaText = rate === null ? 'Weigh in a few times a week for an estimate' : `Moving the other way lately (${rate > 0 ? '+' : ''}${rate.toFixed(1)} lb/week)`;
    const points = [...ctx.bodyweight].reverse().map((p) => ({ x: Date.parse(p.date + 'T12:00:00'), y: p.weight })).filter((p) => p.x >= (g.createdAt || 0) - 14 * DAY);
    return { kind: 'bodyweight', label: dir < 0 ? 'Lose weight' : 'Gain weight', setText: `${calc.fmtNum(target)} lb`, current, start, target, unit: 'lb', pct, done, eta, etaText, trendText: rate !== null ? `${rate > 0 ? '+' : ''}${rate.toFixed(1)} lb/week over 4 weeks` : null, points };
  }
  if (g.type === 'frequency') {
    const weeks = weeklyCounts(ctx.workouts, 12, now);
    const done4 = weeks.slice(-5, -1); // last 4 full weeks
    const current = Math.round((done4.reduce((a, w) => a + w.count, 0) / 4) * 10) / 10;
    let streak = 0;
    for (let i = weeks.length - 2; i >= 0 && weeks[i].count >= g.target; i--) streak++;
    if (weeks.at(-1).count >= g.target) streak++;
    const thisWeek = weeks.at(-1).count;
    const pct = Math.min(1, thisWeek / g.target);
    return { kind: 'frequency', label: 'Workouts per week', setText: `${g.target} a week`, current, start: 0, target: g.target, unit: '/wk', pct, done: thisWeek >= g.target,
      thisWeek, streak, weeks, etaText: thisWeek >= g.target ? 'Done for this week' : `${g.target - thisWeek} more this week`,
      trendText: `Average ${current}/week over the last 4 weeks${streak ? ` · ${streak}-week streak` : ''}` };
  }
  return null;
}

/**
 * Goals worth suggesting from the person's own data. ctx adds: levelFor(ex), profile, rateRange ([lo, hi] lb/week) or null,
 * mainLifts: [ex] most-logged first. Returns goal drafts with a short reason; nothing already covered by an active goal.
 */
export function suggestGoals(goals, ctx) {
  const now = ctx.now ?? Date.now();
  const active = goals.filter((g) => !g.doneAt);
  const out = [];
  for (const ex of ctx.mainLifts) {
    if (out.length >= 2) break;
    if (active.some((g) => g.type === 'lift' && g.exerciseId === ex.id)) continue;
    const sr = ctx.series(ex);
    if (sr.metric.key !== 'e1rm' || sr.points.length < 2) continue;
    const best = Math.max(...sr.points.map((p) => p.y));
    const lvl = ctx.levelFor?.(ex);
    const reps = 8;
    let target; let reason;
    if (lvl?.next && lvl.next <= best * 1.15 && ex.loadType !== 'assisted' && lvl.std?.key !== 'pullup') {
      target = lvl.next;
      reason = `Reaches ${lvl.nextLevel} for your bodyweight`;
    } else {
      target = best * 1.075;
      reason = 'About 7% stronger: a realistic 8–12 week goal';
    }
    const weight = weightFor(target, reps);
    if (ex.loadType === 'assisted') continue;
    out.push({ type: 'lift', exerciseId: ex.id, weight, reps, metric: 'e1rm', target: liftTargetValue(ex, 'e1rm', weight, reps), start: best, reason, title: `${ex.name}: ${calc.fmtNum(weight)} lb${ex.loadType === 'dumbbell' ? ' ea' : ''} × ${reps}` });
  }
  const bw = ctx.bodyweight[0]?.weight;
  const pg = ctx.profile?.goal;
  if (bw && (pg === 'cut' || pg === 'bulk') && ctx.rateRange && !active.some((g) => g.type === 'bodyweight')) {
    const mid = (ctx.rateRange[0] + ctx.rateRange[1]) / 2;
    const target = Math.round(bw + mid * 10);
    out.push({ type: 'bodyweight', target, start: bw, reason: `10 weeks at a steady ${Math.abs(mid).toFixed(1)} lb/week`, title: `Reach ${target} lb` });
  }
  if (!active.some((g) => g.type === 'frequency')) {
    const weeks = weeklyCounts(ctx.workouts, 5, now).slice(0, 4);
    const avg = weeks.reduce((a, w) => a + w.count, 0) / 4;
    const target = Math.max(3, Math.min(6, Math.ceil(avg + (avg % 1 === 0 && avg >= 3 ? 0 : 0.01))));
    out.push({ type: 'frequency', target, reason: avg >= 1 ? `You’ve averaged ${avg.toFixed(1)} a week lately` : 'Showing up consistently drives most of your results', title: `Train ${target}× a week` });
  }
  return out;
}
