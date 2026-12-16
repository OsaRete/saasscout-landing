export const refundWindowDays = 7;
export const billingSupportEmail = "cedeomartineze@gmail.com";

export const recurringBillingTerms =
  "Paid subscriptions are billed monthly by card in USD and renew automatically unless cancelled. You can cancel at any time and keep paid access through the end of your paid period. Cancellation carries no penalty and does not issue a refund.";

export const usdCardEligibility =
  "Paid subscriptions are billed in USD. Visa and Mastercard cards issued outside Brazil are supported, subject to issuer approval. Cards issued in Brazil are currently not supported for USD subscriptions.";

export const refundTerms =
  `You can request a voluntary refund within ${refundWindowDays} calendar days of the relevant initial, renewal, or paid upgrade payment. After that window, refunds remain available where required by applicable law. Your statutory consumer rights remain unaffected.`;

export function voluntaryRefundWindow(paidAt: Date, receivedAt: Date) {
  const paid = paidAt.getTime();
  const received = receivedAt.getTime();
  if (!Number.isFinite(paid) || !Number.isFinite(received) || received < paid) return null;

  // Compare absolute instants. The inclusive boundary gives seven full
  // 24-hour days even if the customer's local UTC offset changes.
  const deadline = new Date(paid + refundWindowDays * 24 * 60 * 60_000);
  if (!Number.isFinite(deadline.getTime())) return null;
  return { deadline, withinWindow: received <= deadline.getTime() };
}
