import test from "node:test";
import assert from "node:assert/strict";
import {
  addIsoDays,
  addIsoMonths,
  brazilDateKey,
  brazilDateTime,
  brazilDayBounds,
  brazilMonthBounds,
  isoMonthDayCount,
  isValidIsoCalendarDate,
} from "../lib/timezone";

test("Brazilian check-in and check-out times are stored as the correct UTC instants", () => {
  assert.equal(brazilDateTime("2026-12-04", "13:00").toISOString(), "2026-12-04T16:00:00.000Z");
  assert.equal(brazilDateTime("2026-12-04", "15:00").toISOString(), "2026-12-04T18:00:00.000Z");
});

test("Brazilian day bounds cover midnight-to-midnight in Sao Paulo, not UTC", () => {
  const range = brazilDayBounds("2026-12-04");
  assert.equal(range.start.toISOString(), "2026-12-04T03:00:00.000Z");
  assert.equal(range.end.toISOString(), "2026-12-05T03:00:00.000Z");
});

test("Brazilian month bounds use an exclusive next-month boundary", () => {
  const range = brazilMonthBounds("2026-12");
  assert.equal(range.start.toISOString(), "2026-12-01T03:00:00.000Z");
  assert.equal(range.end.toISOString(), "2027-01-01T03:00:00.000Z");
});

test("ISO date arithmetic handles month and year boundaries", () => {
  assert.equal(addIsoDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addIsoDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addIsoMonths("2026-12", 1), "2027-01");
  assert.equal(isoMonthDayCount("2027-02"), 28);
  assert.equal(isoMonthDayCount("2028-02"), 29);
});

test("Brazilian calendar date is independent of UTC date near midnight", () => {
  assert.equal(brazilDateKey(new Date("2026-12-04T01:00:00.000Z")), "2026-12-03");
  assert.equal(brazilDateKey(new Date("2026-12-04T04:00:00.000Z")), "2026-12-04");
});

test("invalid calendar dates are rejected", () => {
  assert.equal(isValidIsoCalendarDate("2026-02-29"), false);
  assert.equal(isValidIsoCalendarDate("2028-02-29"), true);
  assert.throws(() => brazilDateTime("2026-02-29", "13:00"), /INVALID_BRAZIL_DATETIME/);
});
