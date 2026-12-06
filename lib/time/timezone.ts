import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const DEFAULT_TIMEZONE = "Asia/Manila";

export function zonedDateTimeToUtc(date: string, time: string, timeZone = DEFAULT_TIMEZONE): Date {
  return fromZonedTime(`${date}T${time}:00`, timeZone);
}

export function formatInSiteZone(
  date: Date,
  timeZone = DEFAULT_TIMEZONE,
  pattern = "yyyy-MM-dd HH:mm",
): string {
  return formatInTimeZone(date, timeZone, pattern);
}

export function calendarDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

export function calendarDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
