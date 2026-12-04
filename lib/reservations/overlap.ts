export type DateRange = { start: Date; end: Date };

/** Hotel stays and blocks use half-open intervals: [start, end). */
export function rangesOverlap(a: DateRange, b: DateRange) {
  return a.start < b.end && a.end > b.start;
}

export function isValidDateRange(range: DateRange) {
  return Number.isFinite(range.start.getTime()) &&
    Number.isFinite(range.end.getTime()) &&
    range.end > range.start;
}
