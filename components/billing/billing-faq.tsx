import Link from "next/link";
import { billingSupportEmail, recurringBillingTerms, refundTerms } from "@/lib/billing/policy";

const questions = [
  {
    question: "How are payments and renewals handled?",
    answer: `${recurringBillingTerms} Stripe hosts Checkout and manages card details. Use the Stripe Customer Portal to update your payment method or see invoice history.`,
  },
  {
    question: "When do my allowances renew?",
    answer: "Free Discovery and Scan allowances renew each UTC calendar month. Paid allowances renew after payment is verified for the next monthly billing period. Validation counts distinct experiments cumulatively per method across plans. Existing research and Validation history stay available under the usual access rules.",
  },
  {
    question: "What happens when I cancel or change plans?",
    answer: "Cancellation stops renewal and paid access continues through the end of the verified period. An eligible Pro upgrade takes effect after verified payment and keeps your renewal date and usage. A scheduled Starter downgrade takes effect with the next verified paid period.",
  },
  {
    question: "How do I request a refund?",
    answer: `${refundTerms} The voluntary window includes the exact deadline seven full days after verified payment. Requests received in time remain eligible for review even if processed later. Email billing support from your account address and include the relevant invoice reference if available.`,
  },
];

export function BillingFaq() {
  return (
    <section aria-labelledby="billing-policy" className="rounded-2xl border border-white/10 bg-[#0B1020] p-5 sm:p-6">
      <h2 id="billing-policy" className="text-xl font-semibold">Billing and refund FAQ</h2>
      <div className="mt-3 divide-y divide-white/10">
        {questions.map(({ question, answer }) => (
          <details key={question} className="py-3">
            <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-violet-400">{question}</summary>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">{answer}</p>
          </details>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3 text-sm text-violet-200">
        <a href={`mailto:${billingSupportEmail}`} className="underline">Email billing support</a>
        <a href={`mailto:${billingSupportEmail}?subject=SaaSScout%20refund%20request`} className="underline">Request a refund by email</a>
        <Link href="/terms#billing" className="underline">Billing terms</Link>
        <Link href="/privacy" className="underline">Privacy Policy</Link>
      </div>
    </section>
  );
}
