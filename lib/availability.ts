import type { AvailabilityBlock, Reservation } from "@/types/pousada";

function isoDateUtcMs(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return Number.NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return Number.NaN;
  }
  return date.getTime();
}

export function hasDateOverlap(startA: string, endA: string, startB: string, endB: string) {
  const aStart = isoDateUtcMs(startA);
  const aEnd = isoDateUtcMs(endA);
  const bStart = isoDateUtcMs(startB);
  const bEnd = isoDateUtcMs(endB);
  if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) return false;
  return aStart < bEnd && bStart < aEnd;
}

export function hasReservationConflict(
  roomSlug: string,
  checkin: string,
  checkout: string,
  reservations: Reservation[],
  blocks: AvailabilityBlock[],
) {
  const conflictsReservations = reservations.some(
    (reservation) =>
      reservation.roomSlug === roomSlug &&
      reservation.status !== "cancelled" &&
      hasDateOverlap(checkin, checkout, reservation.checkin, reservation.checkout),
  );

  const conflictsBlocks = blocks.some(
    (block) =>
      block.roomSlug === roomSlug && hasDateOverlap(checkin, checkout, block.startDate, block.endDate),
  );

  return conflictsReservations || conflictsBlocks;
}
