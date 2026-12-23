export class WeeklyDeadlineError extends Error {}

// All budgets share one monotonic clock. No per-request reset on Reconcile.
export class WeeklyDeadline {
  private readonly started: number;
  private readonly clock: () => number;
  constructor(clock = () => performance.now()) {
    this.clock = clock;
    this.started = clock();
  }
  remaining(until: number) {
    return Math.floor(until - (this.clock() - this.started));
  }
  require(ms: number, until = 150_000) {
    if (this.remaining(until) < ms) throw new WeeklyDeadlineError();
  }
  signal(until = 165_000, cap = 3_000) {
    this.require(1, until);
    return AbortSignal.timeout(Math.max(1, Math.min(cap, this.remaining(until))));
  }
}
