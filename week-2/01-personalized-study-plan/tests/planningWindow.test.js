import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  computePlanningWindow,
  inclusiveUtcDays,
  utcDayStart,
  utcDateLabel,
  roundHours,
  PlanningWindowError,
  MAX_PLAN_DAYS,
} from "../src/lib/planningWindow.js";

const TODAY = new Date("2026-12-15T10:30:00.000Z");
const day = (iso) => new Date(`${iso}T00:00:00.000Z`);

describe("inclusiveUtcDays", () => {
  test("same calendar day counts as one day", () => assert.equal(inclusiveUtcDays(day("2026-12-15"), TODAY), 1));
  test("four days ahead is five inclusive days", () => assert.equal(inclusiveUtcDays(day("2026-12-19"), TODAY), 5));
  test("time of day on either side is ignored", () => {
    assert.equal(inclusiveUtcDays(new Date("2026-12-15T23:59:59.999Z"), new Date("2026-12-15T00:00:00.000Z")), 1);
    assert.equal(inclusiveUtcDays(new Date("2026-12-16T00:00:00.000Z"), new Date("2026-12-15T23:59:59.999Z")), 2);
  });
  test("yesterday is zero or negative", () => {
    assert.equal(inclusiveUtcDays(day("2026-12-14"), TODAY), 0);
    assert.equal(inclusiveUtcDays(day("2026-12-01"), TODAY), -13);
  });
  test("crosses month and year boundaries and leap day", () => {
    assert.equal(inclusiveUtcDays(day("2027-01-02"), TODAY), 19);
    assert.equal(inclusiveUtcDays(day("2028-03-01"), day("2028-02-28")), 3); // 2028 is a leap year
  });
  test("a local-time offset cannot shift the UTC day", () => {
    // 01:00 on the 16th at +05:30 is still the 15th in UTC.
    assert.equal(inclusiveUtcDays(new Date("2026-12-16T01:00:00+05:30"), TODAY), 1);
  });
  test("invalid dates throw", () => assert.throws(() => inclusiveUtcDays("not a date", TODAY), PlanningWindowError));
});

describe("computePlanningWindow", () => {
  const window = (deadline, hoursPerDay = 1.5) => computePlanningWindow({ deadline: day(deadline), hoursPerDay, today: TODAY });

  test("goal four days ahead at 1.5 h/day gives 5 days and 7.5 hours", () => {
    assert.deepEqual(window("2026-12-19"), { days: 5, availableHours: 7.5 });
  });
  test("deadline today gives a one-day plan", () => assert.deepEqual(window("2026-12-15"), { days: 1, availableHours: 1.5 }));
  test("a past deadline is rejected with PAST_DEADLINE", () => {
    assert.throws(() => window("2026-12-14"), { code: "PAST_DEADLINE" });
  });
  test("exactly 30 days is accepted", () => assert.equal(window("2027-01-13").days, MAX_PLAN_DAYS));
  test("31 days is rejected with TOO_LONG", () => {
    assert.throws(() => window("2027-01-14"), { code: "TOO_LONG" });
  });
  test("floating point noise is rounded away", () => {
    assert.equal(window("2026-12-17", 0.1).availableHours, 0.3); // 3 * 0.1 = 0.30000000000000004
    assert.equal(window("2026-12-21", 2.25).availableHours, 15.75);
  });
});

describe("helpers", () => {
  test("utcDayStart returns UTC midnight", () => assert.equal(utcDayStart(TODAY), Date.UTC(2026, 11, 15)));
  test("utcDateLabel formats a UTC date and offsets it", () => {
    assert.equal(utcDateLabel(TODAY), "2026-12-15");
    assert.equal(utcDateLabel(TODAY, 4), "2026-12-19");
  });
  test("roundHours keeps two decimals", () => assert.equal(roundHours(0.1 * 3), 0.3));
});
