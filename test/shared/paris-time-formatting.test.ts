import { describe, expect, it } from "vitest";
import { AGENCY_TIME_ZONE, formatParisTime, formatParisTimestamp } from "../../src/shared/paris-time-formatting";

describe("the time shown to the property manager is the agency's (Europe/Paris), never the server's (rule 15)", () => {
  it("a UTC instant of 21/09/2026 at 11:05 reads 13:05 (summer time), whatever the server time zone", () => {
    expect(AGENCY_TIME_ZONE).toBe("Europe/Paris");
    expect(formatParisTime("2026-09-21T11:05:00.000Z")).toBe("13:05");
    expect(formatParisTime(Date.parse("2026-09-21T11:05:00.000Z"))).toBe("13:05");
    expect(formatParisTime(new Date("2026-09-21T11:05:00.000Z"))).toBe("13:05");
  });

  it("in winter, only one hour apart: 15/01/2026 at 11:05 UTC reads 12:05", () => {
    expect(formatParisTime("2026-01-15T11:05:00.000Z")).toBe("12:05");
  });

  it('an unreadable date does not give "Invalid Date": empty', () => {
    expect(formatParisTime("pas une date")).toBe("");
    expect(formatParisTimestamp("pas une date")).toBe("");
  });

  it('the operation label timestamp ("21/09 13h05") is also in Paris time, with the day changing at Paris midnight', () => {
    expect(formatParisTimestamp("2026-09-21T11:05:00.000Z")).toBe("21/09 13h05");
    // 23:30 UTC on 21/09 = 01:30 on 22/09 in Paris: the date follows the time zone.
    expect(formatParisTimestamp("2026-09-21T23:30:00.000Z")).toBe("22/09 01h30");
    expect(formatParisTimestamp(Date.parse("2026-01-15T11:05:00.000Z"))).toBe("15/01 12h05");
  });
});
