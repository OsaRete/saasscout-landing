import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { getPublicBetaStatus } from "@/lib/auth/public-beta";

const workflowSteps = [
  {
    title: "Discovery",
    text: "Explore available public signals for recurring market problems. Review source excerpts and treat opportunities as hypotheses.",
  },
  {
    title: "Scan",
    text: "Investigate an opportunity with your own research or eligible excerpts from Discovery and published Weekly editions. Review what the evidence supports and where it falls short.",
  },
  {
    title: "Weekly Intelligence",
    text: "Follow recurring market intelligence as editions are published. Review original source excerpts, counterevidence, and questions worth investigating.",
  },
  {
    title: "Validation",
    text: "Test your hypotheses with real participants through interviews, surveys, landing pages, prototypes, MVP feedback, or non-binding commercial interest.",
  },
];

const illustrativeWorkflow = [
  { label: "Discover", text: "Look for repeated complaints about chasing client documents." },
  { label: "Research", text: "Compare reported delays with cases where the current tools work." },
  { label: "Validate", text: "Ask tax preparers to walk through their current process." },
  { label: "Build", text: "Discuss a document checklist or client portal under a separate project quote." },
];

const signalPills = [
  "Repeated complaints",
  "Manual spreadsheet work",
  "Expensive incumbent tools",
  "Workflow handoffs",
  "Niche-specific friction",
  "Automation requests",
  "Unclear ownership",
  "Evidence confidence",
];

const exampleOpportunities = [
  {
    title: "Client intake tracker for solo tax preparers",
    niche: "Independent tax preparers and small bookkeeping firms",
    pain: "Clients send documents late, in mixed formats, and without clear status visibility before filing deadlines.",
    evidence: "Look for reports of missing forms, duplicate email threads, and seasonal deadline pressure.",
    mvp: "A lightweight client portal with checklist status, document reminders, and preparer-side follow-up queues.",
    pricing: "Test whether preparers prefer a seasonal fee or a monthly subscription.",
  },
  {
    title: "Maintenance request triage for boutique property managers",
    niche: "Property managers with 20–150 rental units",
    pain: "Requests arrive through texts, calls, and email, making it hard to prioritize urgent issues and keep tenants updated.",
    evidence: "Check for examples of lost requests, unclear vendor handoffs, and repeat status inquiries.",
    mvp: "A shared inbox that categorizes urgency, groups duplicate updates, and creates a simple tenant status page.",
    pricing: "Compare willingness to pay per unit with a flat monthly fee.",
  },
  {
    title: "Review-response insights for local clinics",
    niche: "Dental, med spa, and wellness clinics with recurring local reviews",
    pain: "Owners struggle to separate one-off complaints from patterns that affect retention and operations.",
    evidence: "Check whether available reviews show repeated scheduling issues or slow replies.",
    mvp: "A review digest that tags repeated issues, drafts response notes, and highlights operational patterns by location.",
    pricing: "Test a subscription per location with clinics that receive enough reviews to use it regularly.",
  },
];

const clarityItems = [
  {
    title: "What SaaSScout helps with",
    points: [
      "Finding recurring market problems in available source material",
      "Reviewing the sources and limitations behind a score when evidence supports one",
      "Summarizing evidence so research starts faster",
      "Suggesting possible MVP and pricing angles",
    ],
  },
  {
    title: "What founders still own",
    points: [
      "Customer interviews and direct validation",
      "Final product, pricing, and positioning decisions",
      "Execution quality, distribution, and sales",
      "Judgment when evidence is incomplete or mixed",
    ],
  },
];

export default async function Home() {
  await connection();
  const betaStatus = await getPublicBetaStatus();
  const betaOpen = betaStatus === "open";
  const betaHref = betaOpen ? "/register" : "#join-beta";
  const betaLabel = betaOpen ? "Join the Free Beta" : "Beta access";
  return (
    <main className="min-h-screen overflow-hidden bg-[#050816] text-white">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_top_left,_rgba(124,58,237,0.22),_transparent_34%),radial-gradient(circle_at_top_right,_rgba(34,211,238,0.14),_transparent_30%),linear-gradient(180deg,_#050816_0%,_#060817_46%,_#03050d_100%)]" />

      {/* Top Bar */}
      <div className="hidden border-b border-white/10 bg-[#02040d]/95 px-6 py-2 text-xs text-gray-400 md:block">
        <div className="mx-auto flex max-w-7xl justify-end gap-6">
          <span>AI-assisted market intelligence</span>
          <span>Evidence-first opportunity scans</span>
          <span>Free Beta for indie founders</span>
        </div>
      </div>

      {/* Navbar */}
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#050816]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <a href="#" className="flex items-center">
            <Image
              src="/brand/logo-main.png"
              alt="SaaSScout"
              width={170}
              height={48}
              priority
              className="h-10 w-auto"
            />
          </a>

          <div className="hidden items-center gap-8 text-sm font-medium text-gray-300 md:flex">
            <a href="#how-it-works" className="transition hover:text-white">
              How it works
            </a>
            <a href="#signals" className="transition hover:text-white">
              Signals
            </a>
            <a href="#examples" className="transition hover:text-white">
              Examples
            </a>
            <a href="#clarity" className="transition hover:text-white">
              Clarity
            </a>
            <a href="#join-beta" className="transition hover:text-white">
              Beta
            </a>
          </div>

          <div className="flex items-center gap-3">
            <Link href="/pricing" className="text-sm font-semibold text-gray-300 transition hover:text-white">Pricing</Link>
            <Link
              href="/login"
              className="hidden rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-gray-300 transition hover:bg-white/5 hover:text-white sm:inline-block"
            >
              Login
            </Link>

            <Link
              href={betaHref}
              className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition hover:bg-violet-500"
            >
              {betaLabel}
            </Link>
          </div>
        </div>
      </nav>

      <section className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 pb-14 pt-16 md:grid-cols-[1.02fr_0.98fr] md:pb-20 md:pt-24">
        <div>
          <div className="mb-6 inline-flex rounded-full border border-violet-400/30 bg-violet-500/10 px-4 py-2 text-sm font-semibold text-violet-200 shadow-lg shadow-violet-950/20">
            Market intelligence and professional development
          </div>

          <h1 className="max-w-4xl text-5xl font-black tracking-tight md:text-7xl">
            From idea to product. We do it for you.
          </h1>

          <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-300 md:text-xl">
            Discover market opportunities, research and validate your ideas, and let us build your digital product.
          </p>

          <p className="mt-4 text-sm text-violet-200">
            Professional development services are quoted separately.
          </p>

          <div className="mt-9 flex flex-col gap-4 sm:flex-row">
            <Link
              href={betaHref}
              className="rounded-2xl bg-violet-600 px-7 py-4 text-center font-bold text-white shadow-xl shadow-violet-600/30 transition hover:-translate-y-0.5 hover:bg-violet-500"
            >
              {betaLabel}
            </Link>

            <a
              href="#examples"
              className="rounded-2xl border border-white/10 bg-white/[0.03] px-7 py-4 text-center font-bold text-gray-200 transition hover:-translate-y-0.5 hover:bg-white/[0.07] hover:text-white"
            >
              View illustrative examples
            </a>
          </div>
        </div>

        <figure className="min-w-0 rounded-[2rem] border border-white/10 bg-[#0B1020]/80 p-6 shadow-2xl shadow-violet-950/30 sm:p-8">
          <figcaption>
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-200">Illustrative workflow</p>
            <h2 className="mt-3 text-2xl font-bold">A client intake tool for tax preparers</h2>
          </figcaption>
          <ol className="mt-6 grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
            {illustrativeWorkflow.map(({ label, text }) => (
              <li key={label} className="rounded-2xl border border-white/10 bg-[#080d1d] p-4">
                <p className="font-semibold text-violet-200">{label}</p>
                <p className="mt-2 text-sm leading-6 text-gray-300">{text}</p>
              </li>
            ))}
          </ol>
        </figure>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-violet-400">
            How it works
          </p>

          <h2 className="text-4xl font-bold tracking-tight md:text-5xl">
            From scattered signals to structured founder decisions.
          </h2>

          <p className="mt-6 text-lg leading-relaxed text-gray-400">
            Use SaaSScout to research a new opportunity or test an idea you already have.
          </p>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {workflowSteps.map((item) => (
            <div
              key={item.title}
              className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-xl shadow-black/20 transition hover:-translate-y-1 hover:border-violet-500/40 hover:bg-white/[0.06]"
            >
              <h3 className="text-xl font-bold">{item.title}</h3>
              <p className="mt-4 text-sm leading-6 text-gray-400">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="signals" className="mx-auto max-w-7xl px-6 py-24">
        <div className="grid items-center gap-14 md:grid-cols-2">
          <div>
            <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-violet-400">
              Market signals
            </p>

            <h2 className="text-4xl font-bold tracking-tight md:text-5xl">
              Built to separate repeated pain from startup noise.
            </h2>

            <p className="mt-6 text-lg leading-relaxed text-gray-400">
              Review reports of recurring problems, who appears affected, and
              evidence that challenges the pattern. When a score is available,
              review its sources and limitations before acting.
            </p>
          </div>

          <div className="rounded-[2rem] border border-white/10 bg-[#0B1020]/90 p-8 shadow-2xl shadow-cyan-950/20">
            <div className="mb-6 flex items-center justify-between border-b border-white/10 pb-5">
              <div>
                <p className="text-sm font-semibold text-cyan-200">Signal map</p>
                <p className="mt-1 text-sm text-gray-500">Inputs founders can evaluate</p>
              </div>
              <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-200">
                Evidence-led
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {signalPills.map((signal) => (
                <div
                  key={signal}
                  className="rounded-2xl border border-white/10 bg-white/[0.05] px-5 py-4 text-sm font-medium text-gray-300"
                >
                  {signal}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="examples" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-violet-400">
            Example output
          </p>

          <h2 className="text-4xl font-bold tracking-tight md:text-5xl">
            Explore three illustrative opportunities.
          </h2>

          <p className="mt-6 text-lg leading-relaxed text-gray-400">
            These hypothetical examples show what to investigate and test before making a decision.
          </p>
        </div>

        <div className="mt-16 grid gap-6 lg:grid-cols-3">
          {exampleOpportunities.map((item) => (
            <article
              key={item.title}
              className="rounded-[2rem] border border-white/10 bg-[#0B1020]/95 p-7 shadow-xl shadow-black/25 transition hover:-translate-y-1 hover:border-cyan-400/40"
            >
              <div className="mb-6">
                <span className="text-xs font-semibold uppercase tracking-widest text-violet-300">
                  Illustrative example
                </span>
                <h3 className="mt-2 text-2xl font-bold leading-tight">{item.title}</h3>
              </div>

              <div className="space-y-4 text-sm leading-6 text-gray-400">
                <p>
                  <span className="font-semibold text-gray-200">Affected niche:</span> {item.niche}
                </p>
                <p>
                  <span className="font-semibold text-gray-200">Pain:</span> {item.pain}
                </p>
                <p>
                  <span className="font-semibold text-gray-200">Evidence to review:</span> {item.evidence}
                </p>
                <p>
                  <span className="font-semibold text-gray-200">MVP angle:</span> {item.mvp}
                </p>
                <p>
                  <span className="font-semibold text-gray-200">Pricing hypothesis to test:</span> {item.pricing}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="clarity" className="mx-auto max-w-7xl px-6 py-24">
        <div className="rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.025] p-8 shadow-2xl md:p-12">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-violet-400">
              Trust through clarity
            </p>
            <h2 className="mt-4 text-4xl font-bold tracking-tight md:text-5xl">
              SaaSScout supports founder judgment. It does not replace it.
            </h2>
            <p className="mt-6 text-lg leading-relaxed text-gray-400">
              The product is designed to make opportunity research more
              structured and evidence-aware, while keeping final validation and
              execution decisions with the founder.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {clarityItems.map((group) => (
              <div key={group.title} className="rounded-3xl border border-white/10 bg-[#080d1d] p-7">
                <h3 className="text-2xl font-bold">{group.title}</h3>
                <ul className="mt-5 space-y-3 text-gray-400">
                  {group.points.map((point) => (
                    <li key={point} className="flex gap-3">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-violet-400" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-24">
        <div className="rounded-[2rem] border border-white/10 bg-[#0B1020] p-10 text-center shadow-2xl md:p-14">
          <p className="text-sm font-semibold uppercase tracking-widest text-violet-400">
            Contact a Professional
          </p>

          <h2 className="mt-4 text-4xl font-bold tracking-tight md:text-5xl">
            Already have an idea? Let us help you bring it to life.
          </h2>

          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-gray-400">
            Discuss a new idea, an opportunity you found, or an existing product
            requirement. Eligible founders can prepare a draft in the workspace,
            then send it through their email app or copy it manually. SaaSScout
            does not send or store the inquiry.
          </p>

          <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-gray-400">
            The SaaSScout owner reviews inquiries personally. Accepted web, SaaS,
            mobile, and custom software projects are contracted and delivered
            outside the app. Projects depend on feasibility, availability, and
            an agreement on scope, price, timeline, and delivery terms.
          </p>
        </div>
      </section>

      <section id="join-beta" className="w-full py-28">
        <div className="border-y border-white/10 bg-gradient-to-r from-violet-600/20 via-[#0B1020] to-cyan-500/10 px-6 py-20 text-center shadow-2xl md:px-20">
          <Image
            src="/brand/logo-icon.png"
            alt="SaaSScout"
            width={64}
            height={64}
            className="mx-auto mb-6 rounded-2xl shadow-xl shadow-violet-950/40"
          />

          <h2 className="text-4xl font-bold tracking-tight md:text-5xl">
            SaaSScout Free Beta
          </h2>

          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-gray-300">
            {betaOpen
              ? "Create a Free account to start your workspace. No invitation is required."
              : betaStatus === "closed"
                ? "Public Beta is currently closed. You can create an account. Workspace access requires existing Beta access."
                : "Beta availability is temporarily unavailable. You can still sign in to check your access."}
          </p>

          <p className="mx-auto mt-4 max-w-2xl text-gray-400">
            Free Beta includes up to three Scan attempts and three Discovery attempts per UTC month.
            Research availability depends on capacity.
          </p>

          <div className="mx-auto mt-8 flex max-w-xl flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/register"
              className="rounded-xl border border-white/10 px-6 py-3 font-semibold text-gray-300 transition hover:bg-white/5 hover:text-white"
            >
              {betaOpen ? betaLabel : "Create an account"}
            </Link>
            <p className="text-sm text-gray-300">
              Already have an account? <Link href="/login" className="font-semibold text-violet-200 underline">Sign in</Link>.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 px-6 py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 md:flex-row">
          <Image
            src="/brand/logo-main.png"
            alt="SaaSScout"
            width={160}
            height={44}
            className="h-9 w-auto"
          />

          <div className="flex flex-wrap justify-center gap-6 text-sm text-gray-400">
            <Link href="/privacy" className="transition hover:text-white">
              Privacy
            </Link>

            <Link href="/terms" className="transition hover:text-white">
              Terms
            </Link>

            <a
              href="mailto:contact@trysaasscout.com"
              className="transition hover:text-white"
            >
              Contact
            </a>

            <Link href="/login" className="transition hover:text-white">
              Login
            </Link>
          </div>

          <p className="text-sm text-gray-500">
            © 2026 SaaSScout. All rights reserved.
          </p>
        </div>
      </footer>
    </main>
  );
}
