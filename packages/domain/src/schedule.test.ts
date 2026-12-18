import { monthlyEquivalent, occurrences, occurrencesInPeriod, type Schedule } from "./schedule";

const s = (over: Partial<Schedule>): Schedule => ({ frequency: "monthly", start: "2026-12-01", end: null, ...over });

describe("occurrences", () => {
  it("once: only the start date, only inside the window", () => {
    expect(occurrences(s({ frequency: "once", start: "2027-03-15" }), "2027-03-01", "2027-03-31")).toEqual(["2027-03-15"]);
    expect(occurrences(s({ frequency: "once", start: "2027-03-15" }), "2027-04-01", "2027-04-30")).toEqual([]);
  });
  it("monthly on the start day", () => {
    expect(occurrences(s({ start: "2026-12-25" }), "2027-01-01", "2027-03-31")).toEqual(["2027-01-25", "2027-02-25", "2027-03-25"]);
  });
  it("monthly clamps the 31st and supports last day", () => {
    expect(occurrences(s({ start: "2027-01-31" }), "2027-01-01", "2027-04-30"))
      .toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(occurrences(s({ start: "2027-01-10", dayOfMonth: "last" }), "2027-01-01", "2027-03-31"))
      .toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("monthly with dayOfMonth before the start day skips the first month", () => {
    expect(occurrences(s({ start: "2026-12-18", dayOfMonth: 10 }), "2026-12-01", "2027-02-28")).toEqual(["2027-01-10", "2027-02-10"]);
    expect(occurrences(s({ start: "2026-12-18", dayOfMonth: 25 }), "2026-12-01", "2027-01-31")).toEqual(["2026-12-25", "2027-01-25"]);
  });
  it("respects the end date", () => {
    expect(occurrences(s({ start: "2027-01-01", end: "2027-03-01" }), "2027-01-01", "2027-12-31")).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
  });
  it("quarterly and yearly", () => {
    expect(occurrences(s({ frequency: "quarterly", start: "2027-01-15" }), "2027-01-01", "2027-12-31"))
      .toEqual(["2027-01-15", "2027-04-15", "2027-07-15", "2027-10-15"]);
    expect(occurrences(s({ frequency: "yearly", start: "2028-02-29" }), "2028-01-01", "2030-12-31"))
      .toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
  });
  it("weekly and fortnightly, with a window that starts long after the start", () => {
    expect(occurrences(s({ frequency: "weekly", start: "2026-12-04" }), "2027-01-01", "2027-01-31"))
      .toEqual(["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]);
    expect(occurrences(s({ frequency: "fortnightly", start: "2026-12-04" }), "2027-01-01", "2027-01-31"))
      .toEqual(["2027-01-01", "2027-01-15", "2027-01-29"]);
  });
  it("counts per period", () => {
    expect(occurrencesInPeriod(s({ frequency: "weekly", start: "2026-12-04" }), "2027-01")).toBe(5);
    expect(occurrencesInPeriod(s({ frequency: "weekly", start: "2026-12-04" }), "2027-02")).toBe(4);
    expect(occurrencesInPeriod(s({ start: "2027-02-01" }), "2027-01")).toBe(0);
  });
  it("monthly equivalents", () => {
    expect(monthlyEquivalent(120000, "monthly")).toBe(120000);
    expect(monthlyEquivalent(120000, "yearly")).toBe(10000);
    expect(monthlyEquivalent(10000, "weekly")).toBe(43333);
    expect(monthlyEquivalent(10000, "once")).toBe(0);
  });
});
