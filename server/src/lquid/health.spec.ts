import { describe, expect, it } from "vitest";
import { jobOk, feedInfo, sessionInfo, processInfo, INTRADAY_RUNNING_LIMIT_MS } from "./health.controller";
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

describe("sessionInfo (session_model heartbeat, info only)", () => {
  // Wed Dec 9, 2026 11:30 AM CT = 17:30Z
  const now = Date.parse("2026-12-09T17:30:00Z");
  const row = (symbol: string, readAt: string | null, date = "2026-12-09", status = "no-sweep") => ({ symbol, date, status, readAt });
  it("fresh read inside the window", () => {
    const s = sessionInfo([row("ES=F", "2026-12-09T17:25:00Z", "2026-12-09", "invalidated"), row("NQ=F", "2026-12-09T17:25:00Z")], now);
    expect(s).toMatchObject({ inWindow: true, ageMin: 5, stale: false, reads: { "ES=F": "invalidated", "NQ=F": "no-sweep" } });
  });
  it("stale when the newest read is too old, or none today after the grace", () => {
    expect(sessionInfo([row("ES=F", "2026-12-09T16:50:00Z")], now).stale).toBe(true);
    expect(sessionInfo([], now).stale).toBe(true);
    expect(sessionInfo([row("ES=F", "2026-12-08T20:00:00Z", "2026-12-08")], now)).toMatchObject({ stale: true, lastReadAt: null });
  });
  it("not stale in the 08:30-08:50 CT grace, outside the window, on weekends or when switched off", () => {
    expect(sessionInfo([], Date.parse("2026-12-09T14:40:00Z")).stale).toBe(false);
    expect(sessionInfo([], Date.parse("2026-12-09T23:00:00Z"))).toMatchObject({ inWindow: false, stale: false });
    expect(sessionInfo([], Date.parse("2026-12-12T17:30:00Z")).stale).toBe(false);
    expect(sessionInfo([], now, true)).toMatchObject({ off: true, stale: false });
  });
});

describe("processInfo (API process start, info only)", () => {
  const now = at("2026-12-10T09:30:00Z").getTime();
  it("start time and whole minutes up from the uptime", () => {
    expect(processInfo(3 * 3600 + 22 * 60 + 7, now, 42)).toEqual({ pid: 42, startedAt: "2026-12-10T06:07:53.000Z", uptimeMin: 202 });
  });
  it("a fresh process is 0 minutes up", () => {
    expect(processInfo(12.4, now, 1).uptimeMin).toBe(0);
  });
  it("a bad uptime reads as just started", () => {
    expect(processInfo(NaN, now, 1)).toEqual({ pid: 1, startedAt: "2026-12-10T09:30:00.000Z", uptimeMin: 0 });
  });
});
