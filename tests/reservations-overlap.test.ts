import test from "node:test";
import assert from "node:assert/strict";
import { isValidDateRange, rangesOverlap } from "../lib/reservations/overlap";

const d = (value: string) => new Date(value);

test("detects partial and full overlap", () => {
  assert.equal(rangesOverlap({start:d("2027-01-01"),end:d("2027-01-04")},{start:d("2027-01-03"),end:d("2027-01-05")}), true);
  assert.equal(rangesOverlap({start:d("2027-01-01"),end:d("2027-01-05")},{start:d("2027-01-02"),end:d("2027-01-03")}), true);
});

test("allows checkout and next check-in on the same boundary", () => {
  assert.equal(rangesOverlap({start:d("2027-01-01T13:00:00"),end:d("2027-01-03T15:00:00")},{start:d("2027-01-03T15:00:00"),end:d("2027-01-05T15:00:00")}), false);
});

test("rejects invalid or zero-length date ranges", () => {
  assert.equal(isValidDateRange({start:d("2027-01-02"),end:d("2027-01-01")}), false);
  assert.equal(isValidDateRange({start:d("invalid"),end:d("2027-01-01")}), false);
  assert.equal(isValidDateRange({start:d("2027-01-01"),end:d("2027-01-01")}), false);
});
