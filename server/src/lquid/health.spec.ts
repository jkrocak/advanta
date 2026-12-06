import { describe, expect, it } from "vitest";
import { jobOk, feedInfo, INTRADAY_RUNNING_LIMIT_MS } from "./health.controller";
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

describe("health info: news feed heartbeat (skeptic staleFeedHours)", () => {
  const now = at("2026-12-06T21:20:00Z").getTime();
  it("fresh feed: age in hours, not stale", () => {
    expect(feedInfo(at("2026-12-06T21:12:47Z"), now, 36)).toEqual({ newestFetchedAt: "2026-12-06T21:12:47.000Z", ageHours: 0.1, staleHours: 36, stale: false });
  });
  it("older than the skeptic limit is stale", () => {
    expect(feedInfo(at("2026-12-05T08:00:00Z"), now, 36).stale).toBe(true);
    expect(feedInfo(at("2026-12-05T10:00:00Z"), now, 36).stale).toBe(false);
  });
  it("no stored story or a bad date counts as stale, never as fresh", () => {
    expect(feedInfo(null, now, 36)).toMatchObject({ newestFetchedAt: null, ageHours: null, stale: true });
    expect(feedInfo("not a date", now, 36).stale).toBe(true);
  });
  it("a clock skew (future fetchedAt) reads as age 0", () => expect(feedInfo(at("2026-12-06T22:00:00Z"), now, 36).ageHours).toBe(0));
});

describe("HealthController wiring", () => {
  it("every constructor parameter after the first has an explicit Nest token (Pick<> compiles to Object)", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync(__dirname + "/health.controller.ts", "utf8");
    const m = src.match(/constructor\(([\s\S]*?)\n  \) \{\}/);
    expect(m).toBeTruthy();
    const params = m![1].split("\n").map((l) => l.trim()).filter(Boolean);
    for (const l of params.filter((l) => /Pick<|Model</.test(l))) expect(l).toMatch(/^@Inject(Model)?\(/);
  });
});
