// Looks through a whole history for runs a person is least likely to know about.
const dayMs = 86400000;
const weekdays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const counts = ['', '', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN'];
const iso = time => new Date(time).toISOString().slice(0, 10);
const commas = value => value.toLocaleString('en-US');

// Day 0 is Monday 1969-12-29, so whole weeks and weekdays fall out of integer division.
const dayNumber = date => Date.parse(date) / dayMs + 3;
const dayDate = day => iso((day - 3) * dayMs);
const weekOf = date => Math.floor(dayNumber(date) / 7);
const monthOf = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const units = {
  day: { of: dayNumber, first: day => day, least: 5 },
  week: { of: weekOf, first: week => week * 7, least: 4 },
  month: { of: monthOf, first: month => dayNumber(iso(Date.UTC(Math.floor(month / 12), month % 12))), least: 3 },
};

function totals(items, key, value) {
  const found = new Map();
  for (const item of items) found.set(key(item), (found.get(key(item)) ?? 0) + value(item));
  return found;
}

// Each family is one idea tried at several levels. Only its most surprising run is kept.
// Workout days in a row are left out because the rhythm card already shows them.
function* rules({ days, workouts }) {
  const atLeast = (amounts, levels, describe) => levels.map(least => ({ ...describe(least), test: at => (amounts.get(at) ?? 0) >= least }));
  const week = ({ date }) => weekOf(date);

  yield* atLeast(new Map(Object.entries(days).map(([date, { steps }]) => [dayNumber(date), steps])), [3000, 5000, 7500, 10000, 12500, 15000, 20000],
    least => ({ family: 'steps', unit: 'day', headline: [commas(least), 'A DAY.'], label: `DAYS IN A ROW OVER ${commas(least)} STEPS` }));
  yield* atLeast(totals(workouts, week, ({ minutes }) => minutes), [60, 90, 120, 150, 200, 250, 300, 400, 500, 600],
    least => ({ family: 'minutes', unit: 'week', headline: [`${least} MIN`, 'OR MORE.'], label: `WEEKS IN A ROW OVER ${least} MINUTES` }));
  yield* atLeast(totals(workouts, week, () => 1), [1, 2, 3, 4, 5, 6, 7],
    least => ({ family: 'count', unit: 'week', headline: least > 1 ? [`${counts[least]} A`, 'WEEK.'] : ['EVERY', 'WEEK.'],
      label: `WEEKS IN A ROW WITH ${least > 1 ? `${least}+ WORKOUTS` : 'A WORKOUT'}` }));
  yield* atLeast(totals(workouts, ({ date }) => monthOf(date), () => 1), [5, 8, 10, 12, 15, 20, 25, 30],
    least => ({ family: 'month', unit: 'month', headline: [`${least}+ A`, 'MONTH.'], label: `MONTHS IN A ROW WITH ${least}+ WORKOUTS` }));
  for (const [index, name] of weekdays.entries()) {
    yield* atLeast(totals(workouts.filter(({ date }) => dayNumber(date) % 7 === index), week, () => 1), [1],
      () => ({ family: 'weekday', unit: 'week', weekday: index, headline: ['EVERY', `${name}.`], label: `${name}S IN A ROW WITH A WORKOUT` }));
  }
  for (const [from, to, headline, when] of [[3, 8, ['BEFORE', 'EIGHT.'], 'BEFORE 8 AM'], [20, 24, ['ONE MORE', 'TONIGHT.'], 'AFTER 8 PM']]) {
    yield* atLeast(totals(workouts.filter(({ hour }) => hour >= from && hour < to), week, () => 1), [1],
      () => ({ family: 'hour', unit: 'week', headline, label: `WEEKS IN A ROW WITH A WORKOUT ${when}` }));
  }
}

// The run and what came around it: 2 for the run itself, 1 for another hit, 0 for a miss.
function around(hits, from, to) {
  const size = Math.min(130, Math.max(26, Math.ceil(((to - from + 1) * 1.5) / 26) * 26));
  const start = Math.max(0, Math.min(hits.length - size, from - Math.floor((size - (to - from + 1)) / 2)));
  return hits.slice(start, start + size).map((hit, i) => (start + i >= from && start + i <= to ? 2 : Number(hit)));
}

// A run may start in an earlier year, but it has to reach into this one. Each is scored by how unlikely
// its length is, given how often the person does that thing at all.
export function findStreaks({ days, workouts }, year) {
  const until = `${year}-12-31`;
  const history = {
    days: Object.fromEntries(Object.entries(days).filter(([date, { steps }]) => date <= until && steps > 0)),
    workouts: workouts.filter(({ date }) => date <= until),
  };
  const recorded = { steps: Object.keys(history.days).sort(), workouts: history.workouts.map(({ date }) => date).sort() };
  const today = [recorded.steps.at(-1), recorded.workouts.at(-1)].filter(Boolean).sort().at(-1);
  const best = new Map();

  for (const { test, ...rule } of rules(history)) {
    const dates = recorded[rule.family === 'steps' ? 'steps' : 'workouts'];
    if (!dates.length) continue;
    const { of, first, least } = units[rule.unit];
    const start = of(dates[0]);
    // The current day, week or month is not over: it can add to a run but never break one.
    const end = test(of(today)) ? of(today) : of(today) - 1;
    const hits = Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => test(start + i));
    const rate = hits.filter(Boolean).length / hits.length;
    if (!(rate < 1)) continue;
    let length = 0;
    for (const [i, hit] of hits.entries()) {
      length = hit ? length + 1 : 0;
      if (length < least || hits[i + 1]) continue;
      const last = rule.weekday === undefined ? first(start + i + 1) - 1 : first(start + i) + rule.weekday;
      const to = dayDate(Math.min(dayNumber(today), last));
      const score = -Math.log10(hits.length * (1 - rate)) - length * Math.log10(rate);
      if (to < `${year}-01-01` || score <= (best.get(rule.family)?.score ?? 0)) continue;
      best.set(rule.family, { ...rule, length, rate, score, to, from: dayDate(first(start + i - length + 1) + (rule.weekday ?? 0)),
        around: around(hits, i - length + 1, i) });
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score)
    // Two rules can describe the same run.
    .filter((streak, i, all) => all.findIndex(({ from, to }) => from === streak.from && to === streak.to) === i);
}
