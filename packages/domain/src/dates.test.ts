import { addDays, addMonthsOn, daysInMonth, diffDays, isISODate, weekdayOf } from "./dates";
import { addPeriods, diffPeriods, periodEnd, periodLabel, periodOf, periodRange, periodStart } from "./period";

describe("dates", () => {
  it("knows month lengths incl. leap years", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
  });
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(diffDays("2026-12-18", "2027-01-01")).toBe(14);
  });
  it("adds months landing on a day, clamped, or last", () => {
    expect(addMonthsOn("2027-01-31", 1, 31)).toBe("2027-02-28");
    expect(addMonthsOn("2027-01-15", 1, "last")).toBe("2027-02-28");
    expect(addMonthsOn("2027-11-10", 2, 10)).toBe("2028-01-10");
    expect(addMonthsOn("2028-01-31", 1, 31)).toBe("2028-02-29");
  });
  it("validates ISO dates", () => {
    expect(isISODate("2027-02-29")).toBe(false);
    expect(isISODate("2028-02-29")).toBe(true);
    expect(isISODate("2027-13-01")).toBe(false);
    expect(isISODate("nope")).toBe(false);
  });
  it("weekday is tz independent", () => {
    expect(weekdayOf("2026-12-18")).toBe(5); // Friday
  });
});

describe("periods", () => {
  it("derives, bounds and steps periods", () => {
    expect(periodOf("2026-12-18")).toBe("2026-12");
    expect(periodStart("2026-12")).toBe("2026-12-01");
    expect(periodEnd("2026-12")).toBe("2026-12-31");
    expect(periodEnd("2028-02")).toBe("2028-02-29");
    expect(addPeriods("2026-12", 1)).toBe("2027-01");
    expect(addPeriods("2026-01", -1)).toBe("2025-12");
    expect(diffPeriods("2026-12", "2027-03")).toBe(3);
    expect(periodRange("2026-11", "2027-01")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(periodRange("2027-01", "2026-11")).toEqual([]);
  });
  it("labels periods", () => {
    expect(periodLabel("2027-01", "en")).toBe("Jan 2027");
  });
});
