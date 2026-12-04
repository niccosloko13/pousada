import { brazilDateTime, formatBrazilDate, isValidIsoCalendarDate } from "@/lib/timezone";

export function isIsoDate(value: string) {
  return isValidIsoCalendarDate(value);
}

export function isValidIsoDateRange(checkinIso: string, checkoutIso: string) {
  if (!isIsoDate(checkinIso) || !isIsoDate(checkoutIso)) return false;
  return brazilDateTime(checkoutIso, "12:00").getTime() > brazilDateTime(checkinIso, "12:00").getTime();
}

export function formatDateBRFromIso(iso: string) {
  if (!isIsoDate(iso)) return iso;
  return formatBrazilDate(brazilDateTime(iso, "12:00"), { day: "2-digit", month: "short", year: "numeric" });
}
