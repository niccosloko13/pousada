export const BRAZIL_TIME_ZONE = "America/Sao_Paulo";

/** Validate a calendar date without relying on the server's local timezone. */
export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export function addIsoDays(value: string, amount: number): string {
  if (!isValidIsoCalendarDate(value) || !Number.isInteger(amount)) {
    throw new Error("INVALID_ISO_DATE");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function addIsoMonths(value: string, amount: number): string {
  if (!/^\d{4}-\d{2}$/.test(value) || !Number.isInteger(amount)) {
    throw new Error("INVALID_ISO_MONTH");
  }
  const [year, month] = value.split("-").map(Number);
  if (month < 1 || month > 12) throw new Error("INVALID_ISO_MONTH");
  const date = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function isoMonthDayCount(value: string): number {
  if (!/^\d{4}-\d{2}$/.test(value)) throw new Error("INVALID_ISO_MONTH");
  const [year, month] = value.split("-").map(Number);
  if (month < 1 || month > 12) throw new Error("INVALID_ISO_MONTH");
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Convert a wall-clock time in Brazil (America/Sao_Paulo, UTC-03:00 in 2026)
 * into an absolute Date for storage/comparison. Never use the server's timezone.
 */
export function brazilDateTime(dateIso: string, time: string): Date {
  if (!isValidIsoCalendarDate(dateIso) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("INVALID_BRAZIL_DATETIME");
  }
  return new Date(`${dateIso}T${time}:00-03:00`);
}

export function brazilDayBounds(dateIso: string): { start: Date; end: Date } {
  return {
    start: brazilDateTime(dateIso, "00:00"),
    end: brazilDateTime(addIsoDays(dateIso, 1), "00:00"),
  };
}

export function brazilMonthBounds(monthIso: string): { start: Date; end: Date } {
  const nextMonth = addIsoMonths(monthIso, 1);
  return {
    start: brazilDateTime(`${monthIso}-01`, "00:00"),
    end: brazilDateTime(`${nextMonth}-01`, "00:00"),
  };
}

export function brazilDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BRAZIL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function formatBrazilDate(
  date: Date,
  options: Intl.DateTimeFormatOptions = { dateStyle: "short" },
): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: BRAZIL_TIME_ZONE,
    ...options,
  }).format(date);
}
