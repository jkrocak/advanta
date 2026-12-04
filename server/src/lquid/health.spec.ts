import { describe, expect, it } from "vitest";
import { jobOk, INTRADAY_RUNNING_LIMIT_MS } from "./health.controller";
import { healthExpectedSession } from "./market-time";

// Fri 2026-12-04; ET = UTC-5
const at = (utc: string) => new Date(utc);

describe("health: running jobs", () => {
  const now = at("2026-12-04T18:35:00Z").getTime();
  it("a running hourly pass is ok inside the limit", () => {
    expect(jobOk({ status: "running", startedAt: new Date(now - 5 * 60e3) }, INTRADAY_RUNNING_LIMIT_MS, now)).toBe(true);
  });
  it("a running pass past the limit is not ok", () => {
    expect(jobOk({ status: "running", startedAt: new Date(now - 25 * 60e3) }, INTRADAY_RUNNING_LIMIT_MS, now)).toBe(false);
  });
  it("ok is ok, error is not, missing is not", () => {
    expect(jobOk({ status: "ok" }, 1, now)).toBe(true);
    expect(jobOk({ status: "error", startedAt: new Date(now) }, INTRADAY_RUNNING_LIMIT_MS, now)).toBe(false);
    expect(jobOk(null, 1, now)).toBe(false);
  });
});

describe("healthExpectedSession", () => {
  it("before the close: previous session", () => expect(healthExpectedSession(at("2026-12-04T19:00:00Z"))).toBe("2026-12-03"));
  it("after 16:30 ET but before nightly due + grace: still previous session", () => {
    expect(healthExpectedSession(at("2026-12-04T21:45:00Z"))).toBe("2026-12-03");
    expect(healthExpectedSession(at("2026-12-04T22:59:00Z"))).toBe("2026-12-03");
  });
  it("after 18:00 ET: today", () => expect(healthExpectedSession(at("2026-12-04T23:00:00Z"))).toBe("2026-12-04"));
  it("Monday before the nightly: Friday", () => expect(healthExpectedSession(at("2026-12-07T22:00:00Z"))).toBe("2026-12-04"));
  it("weekend: Friday", () => expect(healthExpectedSession(at("2026-12-05T15:00:00Z"))).toBe("2026-12-04"));
});
