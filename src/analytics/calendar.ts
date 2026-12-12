/** The server and the operator use the same UTC calendar, regardless of the device's time zone. */
export const VISITOR_RETENTION_DAYS = 90;

export function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function isReportDay(value: unknown, today: string): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= shiftDay(today, 1 - VISITOR_RETENTION_DAYS) &&
    value <= today &&
    Number.isFinite(Date.parse(value)) &&
    shiftDay(value, 0) === value
  );
}
