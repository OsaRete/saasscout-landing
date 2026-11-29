export const WEEKLY_TIMEZONE = "America/Bahia";

const bahiaCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: WEEKLY_TIMEZONE,
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});

export function weeklyCalendar(now: Date) {
  const parts = Object.fromEntries(bahiaCalendar.formatToParts(now).map(({ type, value }) => [type, value]));
  const monday = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const weekday = (monday.getUTCDay() + 6) % 7;
  monday.setUTCDate(monday.getUTCDate() - weekday);
  const date = (offset: number) => {
    const day = new Date(monday);
    day.setUTCDate(day.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  };
  return {
    period: date(0),
    previous: date(-7),
    next: date(7),
    publicationDue: weekday > 0 || Number(parts.hour) >= 6,
    canPrepare: weekday === 0 && Number(parts.hour) >= 4 && Number(parts.hour) < 12,
  };
}
