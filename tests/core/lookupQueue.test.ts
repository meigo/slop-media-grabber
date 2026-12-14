import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LookupQueue } from "../../src/core/lookupQueue";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const deferred = () => {
  let resolve!: (v: string) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<string>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

describe("LookupQueue", () => {
  it("never runs more than concurrency jobs at once", async () => {
    const q = new LookupQueue(2, 0);
    const jobs = [deferred(), deferred(), deferred()];
    const started: number[] = [];
    jobs.forEach((d, i) => q.add(() => (started.push(i), d.promise)));
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([0, 1]);
    jobs[0].resolve("a");
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([0, 1, 2]);
  });

  it("waits delayMs between job starts", async () => {
    const q = new LookupQueue(5, 1000);
    const started: number[] = [];
    for (let i = 0; i < 3; i++) q.add(async () => void started.push(i));
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([0]);
    await vi.advanceTimersByTimeAsync(999);
    expect(started).toEqual([0]);
    await vi.advanceTimersByTimeAsync(1);
    expect(started).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(started).toEqual([0, 1, 2]);
  });

  it("a rejecting job rejects its promise and the queue continues", async () => {
    const q = new LookupQueue(1, 0);
    const failing = q.add(async () => {
      throw new Error("HTTP 429");
    });
    const next = q.add(async () => "ok");
    await expect(failing).rejects.toThrow("HTTP 429");
    await vi.advanceTimersByTimeAsync(0);
    await expect(next).resolves.toBe("ok");
  });

  it("clear rejects pending jobs", async () => {
    const q = new LookupQueue(1, 0);
    const first = deferred();
    q.add(() => first.promise);
    const pending = q.add(async () => "never");
    q.clear();
    await expect(pending).rejects.toThrow("cancelled");
  });

  it("returns the job's value", async () => {
    const q = new LookupQueue(1, 0);
    const p = q.add(async () => 42);
    await vi.advanceTimersByTimeAsync(0);
    await expect(p).resolves.toBe(42);
  });
});
