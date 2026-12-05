import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#050816] px-6 py-16 text-white">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm text-violet-300 hover:text-violet-200">
          ← Back to SaaSScout
        </Link>

        <h1 className="mt-10 text-4xl font-bold">Privacy Policy</h1>

        <p className="mt-6 text-gray-400">
          This policy applies to SaaSScout accounts, research, and Validation
          participation. We collect only the information needed to operate the
          product, including your email, account details, market scans, saved
          ideas, and beta signup information.
        </p>

        <p className="mt-5 text-gray-400">
          We use this information to provide access to the product, improve the
          experience, and understand what features users need. We do not sell
          your personal data.

          SaaSScout may integrate with third-party services and public data providers. 
          We use only the information necessary to provide research insights and 
          comply with the applicable terms governing those services.
        </p>

        <p className="mt-5 text-gray-400">
          Some data may be stored using trusted third-party services such as
          Supabase, Vercel, and analytics or AI providers we may add in the
          future.
          SaaSScout may process publicly available information from third-party
          platforms and public sources to generate research insights. 
          Such information is accessed and used in accordance with the 
          applicable terms and policies of those services.
        </p>

        <h2 className="mt-10 text-2xl font-semibold">Participating in a Validation study</h2>
        <p className="mt-5 text-gray-400">
          The study creator uses your submission to evaluate their idea, prototype, or offer.
          Your answers are available to the creator in their private study. A waitlist requires
          an email address. An MVP or offer study may request an optional email address for
          follow-up with separate consent. Leave names, contact details, and sensitive
          information out of your answers.
        </p>
        <p className="mt-5 text-gray-400">
          You can ask SaaSScout support to access, correct, withdraw, or remove a
          submission. If your confirmation showed a private receipt, include it
          only in your private request. For a waitlist, use the mailbox you
          submitted. Support may verify that you control it and confirm which
          study you joined. If a response cannot be matched reliably, support can
          explain the options. Keep your answers and receipt out of public posts.
        </p>
        <p className="mt-5 text-gray-400">
          To request deletion of your data or contact us about privacy, email us
          at: <span className="text-violet-300">cedeomartineze@gmail.com</span>
        </p>

        <p className="mt-10 text-sm text-gray-500">
          Last updated: 2026
        </p>
      </div>
    </main>
  );
}
