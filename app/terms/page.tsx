import Link from "next/link";
import { billingSupportEmail, recurringBillingTerms, refundTerms, usdCardEligibility } from "@/lib/billing/policy";

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#050816] px-6 py-16 text-white">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm text-violet-300 hover:text-violet-200">
          ← Back to SaaSScout
        </Link>

        <h1 className="mt-10 text-4xl font-bold">Terms of Use</h1>

        <p className="mt-6 text-gray-400">
          SaaSScout is a beta research and validation service. The service may
          change, improve, or become temporarily unavailable as we continue
          building and testing the platform.
        </p>

        <p className="mt-5 text-gray-400">
          SaaSScout provides software opportunity research and idea analysis for
          informational purposes only. We do not guarantee that any idea,
          score, market insight, or recommendation will lead to business success.
        </p>

        <p className="mt-5 text-gray-400">
          You are responsible for validating ideas, researching markets, and
          making your own business decisions before building or investing in any
          product.
        </p>

        <p className="mt-5 text-gray-400">
          By using SaaSScout, you agree not to misuse the platform, attempt to
          access other users’ data, or use the product for unlawful purposes.
        </p>

        <section id="billing" className="mt-10 space-y-4 text-gray-400">
          <h2 className="text-2xl font-semibold text-white">Billing, cancellation and refunds</h2>
          <p>{recurringBillingTerms} You can cancel in Billing. Free accounts do not require a payment method.</p>
          <p>{usdCardEligibility}</p>
          <p>{refundTerms} This includes any applicable statutory right to withdraw, and refunds required for duplicate or unauthorized payments or service failures.</p>
          <p>
            <a href={`mailto:${billingSupportEmail}?subject=SaaSScout%20refund%20request`} className="text-violet-300 underline">Email billing support to request a refund</a>.
            Include the invoice number from your Stripe receipt if available. We use the original receipt time of your request even if review takes longer.
          </p>
        </section>

        <p className="mt-5 text-gray-400">
          For other questions, <a href={`mailto:${billingSupportEmail}`} className="text-violet-300 underline">contact SaaSScout</a>.
        </p>

        <p className="mt-10 text-sm text-gray-500">
          Last updated: 2026
        </p>
      </div>
    </main>
  );
}