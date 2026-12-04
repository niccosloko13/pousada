import assert from "node:assert/strict";
import testCase from "node:test";
import { dateRangesOverlap } from "../lib/reservations/inventory";

const day = (value: string) => new Date(`${value}T13:00:00.000Z`);

testCase("datas adjacentes de check-out e check-in não conflitam", () => {
  assert.equal(
    dateRangesOverlap({ checkin: day("2026-12-10"), checkout: day("2026-12-12") }, { checkin: day("2026-12-12"), checkout: day("2026-12-14") }),
    false,
  );
});

testCase("períodos parcialmente sobrepostos conflitam", () => {
  assert.equal(
    dateRangesOverlap({ checkin: day("2026-12-10"), checkout: day("2026-12-13") }, { checkin: day("2026-12-12"), checkout: day("2026-12-14") }),
    true,
  );
});

testCase("períodos contidos também conflitam", () => {
  assert.equal(
    dateRangesOverlap({ checkin: day("2026-12-10"), checkout: day("2026-12-15") }, { checkin: day("2026-12-11"), checkout: day("2026-12-12") }),
    true,
  );
});
