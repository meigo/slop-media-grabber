interface Entry {
  job: () => Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}

/** Runs jobs with at most `concurrency` at once and at least `delayMs` between starts, so lookups stay polite. */
export class LookupQueue {
  private queue: Entry[] = [];
  private running = 0;
  private lastStart = -Infinity;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly concurrency: number;
  private readonly delayMs: number;

  constructor(concurrency: number, delayMs: number) {
    this.concurrency = concurrency;
    this.delayMs = delayMs;
  }

  add<T>(job: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ job, resolve: resolve as (v: unknown) => void, reject });
      this.pump();
    });
  }

  /** Drops every job that hasn't started; their promises reject with "cancelled". */
  clear(): void {
    for (const e of this.queue.splice(0)) e.reject(new Error("cancelled"));
  }

  private pump(): void {
    if (this.timer || this.running >= this.concurrency || !this.queue.length) return;
    const wait = this.lastStart + this.delayMs - Date.now();
    if (wait > 0) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.pump();
      }, wait);
      return;
    }
    const entry = this.queue.shift()!;
    this.running++;
    this.lastStart = Date.now();
    entry
      .job()
      .then(entry.resolve, entry.reject)
      .finally(() => {
        this.running--;
        this.pump();
      });
    this.pump();
  }
}
