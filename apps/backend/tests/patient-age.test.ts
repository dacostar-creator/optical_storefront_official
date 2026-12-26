import { ageOn, parseYmd } from "../src/lib/patient-age";

/** F24 · the age printed on the lab ticket: whole years on the day of the sale, in the store's calendar. */
describe("ageOn", () => {
  it("birthday today: the new age; tomorrow: still the old one", () => {
    expect(ageOn("1979-03-12", "2026-03-12")).toBe(47);
    expect(ageOn("1979-03-12", "2026-03-11")).toBe(46);
    expect(ageOn("1979-03-12", "2026-03-13")).toBe(47);
    expect(ageOn("1979-03-13", "2026-03-12")).toBe(46);
  });

  it("birthday in a later month of the same year is not reached yet", () => {
    expect(ageOn("1990-12-31", "2026-12-30")).toBe(35);
    expect(ageOn("1990-12-31", "2026-12-31")).toBe(36);
    expect(ageOn("1990-01-01", "2026-01-01")).toBe(36);
  });

  it("29 February: completed on 1 March in a year without one, on the 29th in a leap year", () => {
    expect(ageOn("2000-02-29", "2023-02-28")).toBe(22);
    expect(ageOn("2000-02-29", "2023-03-01")).toBe(23);
    expect(ageOn("2000-02-29", "2024-02-28")).toBe(23);
    expect(ageOn("2000-02-29", "2024-02-29")).toBe(24);
  });

  it("the day of birth itself: 0", () => {
    expect(ageOn("2026-12-20", "2026-12-20")).toBe(0);
    expect(ageOn("2026-06-01", "2026-12-20")).toBe(0);
  });

  it("an invalid date, in either position, is null", () => {
    for (const bad of ["", "nope", "1979-02-30", "1979-13-01", "1979-00-10", "1979-3-12", "79-03-12", null, undefined, 19790312, {}]) {
      expect(ageOn(bad, "2026-03-12")).toBeNull();
      expect(ageOn("1979-03-12", bad)).toBeNull();
    }
    expect(ageOn("2001-02-29", "2026-03-12")).toBeNull();
  });

  it("a birth date in the future is null", () => {
    expect(ageOn("2027-01-01", "2026-12-20")).toBeNull();
    expect(ageOn("2026-12-21", "2026-12-20")).toBeNull();
  });

  it("over 120 is null; exactly 120 is not", () => {
    expect(ageOn("1900-01-01", "2026-12-20")).toBeNull();
    expect(ageOn("1906-12-20", "2026-12-20")).toBe(120);
    expect(ageOn("1905-12-20", "2026-12-20")).toBeNull();
    expect(ageOn("1905-12-21", "2026-12-20")).toBe(120);
  });

  it("parseYmd only accepts real calendar dates", () => {
    expect(parseYmd("2028-02-29")).toEqual([2028, 2, 29]);
    expect(parseYmd("2027-02-29")).toBeNull();
    expect(parseYmd(" 2028-02-29 ")).toEqual([2028, 2, 29]);
  });
});
