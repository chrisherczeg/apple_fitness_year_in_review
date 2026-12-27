import table from './peers.json' with { type: 'json' };

const walkType = 'HKWorkoutActivityTypeWalking';
const mile = 1609.344;

function ageOn(birth, date) {
  return Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - (date.slice(5) < birth.slice(5) ? 1 : 0);
}

// The survey asks about moderate and vigorous activity, and the CDC counts walking from 2.5 mph.
const countsAsExercise = ({ type, minutes, distance }) => type !== walkType || !distance || distance / mile >= (minutes / 60) * 2.5;

// Compares weekly exercise with US adults of the same age and sex (CDC, National Health Interview Survey 2024).
// Needs a birth date, which the export has when it is filled in under Health Details.
export function comparePeers({ days, workouts, profile }, year) {
  const recorded = [...Object.keys(days), ...workouts.map(({ date }) => date)].sort();
  const through = recorded.filter(date => date.startsWith(`${year}-`)).at(-1);
  const age = profile?.birth && through ? ageOn(profile.birth, through) : 0;
  const low = table.ages.findLast(start => age >= start);
  if (!low) return undefined;
  const from = recorded[0] > `${year}-01-01` ? recorded[0] : `${year}-01-01`;
  const weeks = ((Date.parse(through) - Date.parse(from)) / 86400000 + 1) / 7;
  if (weeks < 4) return undefined;
  const minutes = workouts.filter(workout => workout.date.startsWith(`${year}-`) && countsAsExercise(workout))
    .reduce((sum, workout) => sum + workout.minutes, 0) / weeks;
  const next = table.ages[table.ages.indexOf(low) + 1];
  const { below } = table.groups[`${profile.sex ?? 'all'}-${low}`];
  return {
    group: `${{ male: 'men', female: 'women' }[profile.sex] ?? 'adults'} ${next ? `${low}–${next - 1}` : `${low}+`}`,
    minutes,
    // The table holds tenths of a percent and stops short of everyone.
    percent: Math.min(99, Math.floor((below[table.minutes.findLastIndex(step => minutes >= step)] ?? 0) / 10)),
    typical: table.minutes[Math.max(0, below.findLastIndex(share => share < 500))],
  };
}
