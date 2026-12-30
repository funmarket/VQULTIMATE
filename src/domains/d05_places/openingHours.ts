/**
 * Reads the common part of OpenStreetMap's opening_hours text. Anything it does not fully
 * understand gives null: showing nothing is better than sending someone to a closed door.
 * Public holidays are not known; rules depending on them remain unknown.
 */
export interface OpenStatus { open: boolean; until?: string }

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const RULE = new RegExp(`^(?:(${DAY}(?:-${DAY})?(?:\\s*,\\s*${DAY}(?:-${DAY})?)*):?\\s+)?(off|closed|[\\d:\\-,\\s]+)$`);
const SPAN = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/;

/** One list of [start, end] minutes for each day, Monday first. An end past 1440 runs into the next day. */
function readWeek(text: string): [number, number][][] | null {
  const week: [number, number][][] = DAYS.map(() => []);
  if (text === '24/7') return week.map(() => [[0, 1440]]);
  const parts = text.split(';').map(value => value.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  for (const part of parts) {
    const rule = part.match(RULE);
    if (!rule) return null;
    const [, days, times] = rule;
    const spans: [number, number][] = [];
    if (times !== 'off' && times !== 'closed') {
      for (const piece of times.split(',')) {
        const span = piece.trim().match(SPAN);
        if (!span) return null;
        const [, h1, m1, h2, m2] = span.map(Number);
        if (h1 >= 24 || h2 > 24 || m1 > 59 || m2 > 59 || (h2 === 24 && m2 !== 0)) return null;
        const start = h1 * 60 + m1;
        const end = h2 * 60 + m2;
        if (start === end) return null;
        spans.push([start, end > start ? end : end + 1440]);
      }
    }
    for (const range of days ? days.split(',') : ['Mo-Su']) {
      const [from, to = from] = range.trim().split('-').map(day => DAYS.indexOf(day));
      for (let day = from; ; day = (day + 1) % 7) {
        week[day] = spans;
        if (day === to) break;
      }
    }
  }
  return week;
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** `at` is read in the viewer's own time zone, so call this only for places near the viewer. */
export function openStatus(hours: string | null | undefined, at = new Date()): OpenStatus | null {
  const week = hours ? readWeek(hours.trim()) : null;
  if (!week) return null;
  if (week.every(spans => spans.length === 1 && spans[0][0] === 0 && spans[0][1] === 1440)) return { open: true };
  const day = (at.getDay() + 6) % 7;
  const now = at.getHours() * 60 + at.getMinutes();
  const today = week[day].find(([start, end]) => now >= start && now < end);
  if (today) return { open: true, until: clock(today[1]) };
  const lateNight = week[(day + 6) % 7].find(([, end]) => now + 1440 < end);
  return lateNight ? { open: true, until: clock(lateNight[1]) } : { open: false };
}

/** Hours are compared with the viewer's clock, which is only right for places close by. */
export const NEARBY_METERS = 100_000;

export function statusNearby(place: { opening_hours?: string | null; distance_meters?: number }, at?: Date): OpenStatus | null {
  return place.distance_meters !== undefined && place.distance_meters <= NEARBY_METERS ? openStatus(place.opening_hours, at) : null;
}
