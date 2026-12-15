import { voluntaryRefundWindow } from "../lib/billing/policy.ts";

const timestamps = process.argv.slice(2);
const explicitZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const result = timestamps.length === 2 && timestamps.every((value) => explicitZone.test(value))
  ? voluntaryRefundWindow(new Date(timestamps[0]), new Date(timestamps[1]))
  : null;

if (!result) {
  console.error("Provide the confirmed Stripe payment timestamp and original support-mail receipt timestamp with time zones.");
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({
    voluntaryDeadlineUtc: result.deadline.toISOString(),
    voluntaryWindow: result.withinWindow ? "within" : "elapsed",
    statutoryReview: "Review applicable statutory rights and other required refund grounds independently.",
  }, null, 2));
}
