// Heavy / Moderate / Light: how each exercise should be trained, personalized to the lifter.
// Evidence: muscle grows across a wide range of loads when sets go close to failure, but max strength
// grows most with heavy loads (Schoenfeld 2017, Lopez 2021). So stable lifts where strength matters go
// heavy; small-muscle and joint-heavy isolation work goes lighter. The person's goal, experience, sore
// joints and their own logs move each exercise from there. A plan or routine they wrote always wins.

import * as calc from './calc.js';

export const ZONES = {
  heavy: { label: 'Heavy', reps: [5, 8], rest: 150, short: 'Fewer reps, heavier weight' },
  moderate: { label: 'Moderate', reps: [8, 12], rest: 120, short: 'Middle reps and weight' },
  light: { label: 'Light', reps: [12, 20], rest: 75, short: 'More reps, lighter weight, still close to failure' },
};
const ORDER = ['light', 'moderate', 'heavy'];
const step = (z, n) => ORDER[Math.max(0, Math.min(2, ORDER.indexOf(z) + n))];

export const JOINTS = {
  shoulders: { label: 'Shoulders', re: /(?<!leg\s)press|bench|\bdips?\b|lateral|front raise|\bfly|flye|pec deck|upright|overhead|push[\s-]?up/i },
  elbows: { label: 'Elbows', re: /(?<!(leg|ham\w*|lying|seated|nordic)\s)curl|tricep|pushdown|skull|(?<!(leg|back|hip)\s)extension|close[\s-]?grip|\bdips?\b|chin/i },
  knees: { label: 'Knees', re: /squat|leg press|hack|lunge|split|leg extension|step[\s-]?up|pendulum/i },
  back: { label: 'Lower back', re: /deadlift|\brdl\b|romanian|good morning|bent[\s-]?over|barbell row|pendlay|back squat|squat \(barbell\)/i },
  wrists: { label: 'Wrists', re: /barbell curl|ez[\s-]?bar|front squat|push[\s-]?up|wrist/i },
};

export const EXPERIENCE = {
  new: { label: 'Under 6 months' },
  some: { label: '6 months – 2 years' },
  long: { label: '2+ years' },
};

/** What kind of lift this is, from its name and how it's loaded. */
export function kindOf(ex) {
  const n = ex?.name || '';
  if (!ex || ex.loadType === 'cardio') return null;
  if (/lateral|front raise|rear delt|reverse (pec|fly)|face pull|(?<!(leg|ham\w*|lying|seated|nordic)\s)curl|tricep|pushdown|skull|kickback|calf|crunch|\babs?\b|plank|leg raise|wrist|shrug/i.test(n)) return 'iso-small';
  if (/leg extension|leg curl|ham(string)? curl|abduct|adduct|pec deck|\bfly|flye|pullover|glute kickback|back extension/i.test(n)) return 'iso-big';
  if (/deadlift|\brdl\b|romanian|good morning|squat \(barbell\)|back squat|front squat|bench press \(barbell\)|overhead press|\bohp\b|barbell row|pendlay|clean|snatch/i.test(n)) return 'free';
  if (/pull[\s-]?up|chin[\s-]?up|\bdips?\b|pulldown|cable row|seated row|push[\s-]?up|lunge|split squat|step[\s-]?up/i.test(n)) return 'mid';
  if (/press|squat|leg press|hack|row|hip thrust|pendulum|smith|t[\s-]?bar/i.test(n)) return 'stable';
  return 'mid';
}

const BASE = { free: 'heavy', stable: 'heavy', mid: 'moderate', 'iso-big': 'moderate', 'iso-small': 'light' };

export function zoneOfReps(lo, hi) {
  if (hi <= 8) return 'heavy';
  if (lo >= 12) return 'light';
  return 'moderate';
}
export const repsText = (z) => `${ZONES[z].reps[0]}–${ZONES[z].reps[1]}`;

/** Best estimated 1RM per session, newest first. */
function sessionBests(ex, hist) {
  return hist.map((h) => {
    let best = 0;
    for (const s of h.entry.sets || []) {
      if (!calc.isCompletedWorkSet(s)) continue;
      const v = calc.setLoad(ex, s).value;
      const e = calc.e1rm(v, s.reps);
      if (e && e > best) best = e;
    }
    return { at: h.at, best };
  }).filter((x) => x.best > 0);
}

/**
 * The zone for one exercise for this person.
 * opts: { profile, hist (newest first: [{ at, entry }]), workoutsLogged, fixedReps, fixedBy: 'plan'|'routine'|null, now }
 * Returns { zone, reps: '8–12', rest, source: 'you'|'plan'|'routine'|'auto', reasons: [string], base } or null (cardio).
 */
export function zoneFor(ex, opts = {}) {
  const kind = kindOf(ex);
  if (!kind) return null;
  const { profile = {}, hist = [], workoutsLogged = 0, fixedReps = '', fixedBy = null, now = Date.now() } = opts;
  const base = BASE[kind];
  const out = (zone, source, reasons, reps) => ({ zone, reps: reps || repsText(zone), rest: ZONES[zone].rest, source, reasons, base, kind });

  if (ex.zone && ZONES[ex.zone]) return out(ex.zone, 'you', ['You picked this. Tap Auto to let the app choose again.']);

  const fixed = fixedReps ? /(\d{1,2})\s*(?:[-–—]|to)\s*(\d{1,2})|(\d{1,2})/.exec(fixedReps) : null;
  if (fixed && fixedBy) {
    const lo = +(fixed[1] || fixed[3]); const hi = +(fixed[2] || fixed[3]);
    return out(zoneOfReps(lo, hi), fixedBy, [fixedBy === 'plan' ? `Set by your plan: ${fixedReps} reps.` : `Set by your routine: ${fixedReps} reps.`], fixedReps);
  }

  const reasons = [];
  let z = base;
  reasons.push({
    free: 'A big free-weight lift: heavy sets build the most strength here.',
    stable: 'A stable compound lift: you can push heavy weight safely, which builds the most strength.',
    mid: 'A compound lift where control matters more than max weight, so middle reps work best.',
    'iso-big': 'An isolation lift for a big muscle: middle reps keep the tension on the muscle.',
    'iso-small': 'A small-muscle isolation lift: heavy weight here turns into swinging and joint stress, so lighter weight for more reps grows it just as well.',
  }[kind]);

  // experience: learn the big free-weight lifts with moderate weight first
  const exp = profile.experience || (workoutsLogged < 12 ? 'new' : 'some');
  if (exp === 'new' && kind === 'free') {
    z = step(z, -1);
    reasons.push('You’re newer to lifting, so 8–12 reps lets you practise form at a safer weight. It moves to heavy once you’ve been training 6+ months.');
  }

  // sore joints: one step lighter for lifts that load them
  const sore = (profile.joints || []).filter((j) => JOINTS[j] && JOINTS[j].re.test(ex.name));
  if (sore.length && z !== 'light') {
    z = step(z, -1);
    reasons.push(`Easier on your ${sore.map((j) => JOINTS[j].label.toLowerCase()).join(' and ')}: lighter weight for more reps builds the same muscle with less joint stress.`);
  }

  // goal
  if (profile.goal === 'cut' && z === 'heavy') reasons.push('On a cut, keeping heavy sets on your main lifts is what holds on to strength and muscle.');
  if (profile.goal === 'bulk' && z === 'light') reasons.push('Building muscle: light sets count fully as long as you finish 0–2 reps short of failure.');

  // your own logs: stalled for 3+ weeks in this zone → switch it up for a block
  const bests = sessionBests(ex, hist);
  if (bests.length >= 6) {
    const recent = bests.slice(0, 3); const older = bests.slice(3);
    const span = (bests[0].at - bests[bests.length - 1].at) / 86400000;
    const topOld = Math.max(...older.map((b) => b.best));
    if (span >= 21 && Math.max(...recent.map((b) => b.best)) <= topOld + 1e-9) {
      const bestAt = older.find((b) => b.best === topOld)?.at || bests[bests.length - 1].at;
      const weeks = Math.max(3, Math.round((now - bestAt) / (7 * 86400000)));
      const to = z === 'heavy' ? 'moderate' : z === 'light' ? 'moderate' : kind === 'iso-small' ? 'light' : 'heavy';
      if (to !== z) {
        reasons.push(`No new best in ${weeks} weeks at ${repsText(z)} reps, so the app switched to ${repsText(to)} for a few weeks. A new rep range is a fresh stimulus, and it switches back later.`);
        z = to;
      }
    }
  }
  return out(z, 'auto', reasons);
}
