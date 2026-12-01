import { Link } from "react-router-dom";
import {
  ArrowRight,
  Brain,
  Camera,
  Check,
  Compass,
  Globe2,
  MapPin,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { BrandLockup } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { CountUp } from "../components/CountUp";
import { PrizeCountdown } from "../components/Countdown";

const PROMISES = [
  {
    icon: Brain,
    title: "A daily quiz worth showing up for",
    text: "Ten questions on Ethiopian history, culture and heritage — with photo rounds on the places themselves. Answer fast, answer right, climb the monthly table.",
    accent: "from-brand-600 to-leaf-500",
  },
  {
    icon: Compass,
    title: "Fifty places, mapped door to door",
    text: "What it is, what to do there, the best months to go and the drive from wherever you are — drawn on OpenStreetMap, not in a separate tab.",
    accent: "from-brand-500 to-accent-500",
  },
  {
    icon: Camera,
    title: "Stories from people who went",
    text: "Share a trip with photos and a rating, save what you want to see, and follow the travellers whose taste you trust.",
    accent: "from-leaf-600 to-brand-700",
  },
];

const STEPS = [
  { icon: Brain, title: "Open the daily challenge", text: "Free once a day. Ten questions, 100 seconds, no install." },
  { icon: MapPin, title: "Plan the trip it inspires", text: "Save places, check the road, pick your season." },
  { icon: Users, title: "Share what you found", text: "Post the photos, tag the place, help the next traveller." },
];

/** Public front page: what Ethio Quest is, before anyone signs in. */
export function LandingPage() {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Link to="/" aria-label="Ethio Quest home" className="rounded-lg focus-visible:ring-2 focus-visible:ring-brand-500">
            <BrandLockup size="md" />
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <Link to="/login" className="btn-ghost btn-sm hidden sm:inline-flex">
              Sign in
            </Link>
            <Link to="/register" className="btn-primary btn-sm">
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden text-white">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ backgroundImage: "linear-gradient(135deg, #052618 0%, #0b4429 46%, #14703f 100%)" }}
            aria-hidden
          />
          <div className="tilet-strip pointer-events-none absolute inset-x-0 top-0 h-1.5 opacity-90" aria-hidden />
          <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-leaf-400/25 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-accent-300/20 blur-3xl" aria-hidden />

          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div className="animate-slide-up">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[10px] font-black uppercase tracking-[0.26em] text-leaf-100 backdrop-blur">
                <Sparkles className="h-3.5 w-3.5 text-accent-300" aria-hidden />
                Ethiopia&apos;s daily challenge
              </p>

              <h1 className="mt-5 font-display text-4xl font-black leading-[1.03] tracking-tight sm:text-6xl">
                Learn the country.
                <br />
                <span className="bg-gradient-to-r from-accent-200 via-accent-300 to-leaf-300 bg-clip-text text-transparent">
                  Then go see it.
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-leaf-100/80 sm:text-base">
                Ten questions a day on Ethiopian history and heritage, fifty places worth the trip with the road to
                get there, and the travellers who went first. Free to start — no app store, no install.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="group inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-gradient-to-r from-leaf-200 via-leaf-300 to-accent-200 px-6 text-sm font-black text-leaf-950 shadow-[0_18px_40px_-16px_rgba(144,238,144,0.55)] ring-1 ring-white/40 transition hover:-translate-y-0.5"
                >
                  Create your free account
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
                >
                  I already play
                </Link>
              </div>

              <dl className="mt-9 grid max-w-lg grid-cols-3 gap-3 text-white">
                {[
                  { label: "questions a day", value: 10, suffix: "" },
                  { label: "places mapped", value: 50, suffix: "" },
                  { label: "ETB monthly prize", value: 100000, suffix: "" },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2.5 backdrop-blur">
                    <dt className="text-lg font-black leading-tight tabular-nums sm:text-2xl">
                      <CountUp value={stat.value} suffix={stat.suffix} />
                    </dt>
                    <dd className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">{stat.label}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* A still of the challenge, so the product is visible before sign-up. */}
            <div className="relative mx-auto w-full max-w-md animate-pop-in" aria-hidden>
              <div className="absolute -inset-6 rounded-[2rem] bg-leaf-300/10 blur-2xl" />
              <div className="relative rounded-[1.6rem] border border-white/15 bg-white/95 p-4 text-leaf-950 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.7)]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-leaf-800">
                    Daily challenge
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-leaf-950/5 px-2.5 py-1 text-[11px] font-black tabular-nums text-leaf-900">
                    100s
                  </span>
                </div>

                <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-leaf-700/70">
                  Question 3 of 10 · History
                </p>
                <p className="mt-1.5 font-display text-lg font-bold leading-snug">
                  The rock-hewn churches of Bete Giyorgis were carved from a single block of stone in…
                </p>

                <ul className="mt-3 flex flex-col gap-2 text-sm font-semibold">
                  {[
                    { label: "Axum", correct: false },
                    { label: "Lalibela", correct: true },
                    { label: "Gondar", correct: false },
                    { label: "Harar", correct: false },
                  ].map((option) => (
                    <li
                      key={option.label}
                      className={
                        option.correct
                          ? "flex items-center justify-between rounded-xl border-2 border-brand-500 bg-brand-50 px-3 py-2 text-brand-900"
                          : "flex items-center justify-between rounded-xl border border-leaf-200 bg-white px-3 py-2 text-leaf-900/70"
                      }
                    >
                      {option.label}
                      {option.correct && <Check className="h-4 w-4" />}
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex items-center justify-between rounded-xl bg-leaf-50 px-3 py-2 text-[11px] font-bold text-leaf-800">
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="h-3.5 w-3.5" aria-hidden /> +10 points
                  </span>
                  <span className="text-leaf-700/70">Next in 1s</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* What you get */}
        <section className="mx-auto max-w-6xl px-4 py-16">
          <div className="mb-8 max-w-2xl">
            <p className="kicker">Three things, done properly</p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-4xl">
              Built for the country, not adapted to it
            </h2>
          </div>
          <ul className="grid gap-4 md:grid-cols-3">
            {PROMISES.map(({ icon: Icon, title, text, accent }) => (
              <li key={title} className="card-hover rounded-xl border border-line bg-surface p-5">
                <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${accent} text-white shadow-sm`}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-display text-lg font-bold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Prize band */}
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <div className="relative overflow-hidden rounded-2xl border border-brand-900/20 bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 p-6 text-white sm:p-8">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent-300/20 blur-3xl" aria-hidden />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-accent-200">Monthly prize draw</p>
                <h2 className="mt-1.5 font-display text-2xl font-bold sm:text-3xl">ETB 100,000 for the top score</h2>
                <p className="mt-1.5 max-w-lg text-sm text-leaf-100/80">
                  Every completed attempt counts. Retries cost ETB 3; the free play resets at midnight East Africa Time.
                </p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
                <PrizeCountdown period="MONTHLY" variant="dark" label="This month closes in" />
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
            <div>
              <p className="kicker">How it works</p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">Three taps to your first streak</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                No card, no download. Sign up with an email and the day&apos;s challenge is already waiting.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
                <Globe2 className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden />
                Amharic · Afaan Oromoo · Tigrinya · English
              </div>
            </div>
            <ol className="flex flex-col gap-3">
              {STEPS.map(({ icon: Icon, title, text }, index) => (
                <li key={title} className="flex items-start gap-4 rounded-xl border border-line bg-surface p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-bold">
                      <span className="mr-2 text-[11px] font-black text-muted">0{index + 1}</span>
                      {title}
                    </p>
                    <p className="mt-0.5 text-sm text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Closing call */}
        <section className="mx-auto max-w-6xl px-4 pb-20">
          <div className="rounded-2xl border border-line bg-surface p-8 text-center">
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Today&apos;s ten questions are waiting</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Join the players climbing this month&apos;s table — and find the next place you will actually go.
            </p>
            <Link to="/register" className="btn-primary mt-5 inline-flex">
              Start for free
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface/60">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-muted sm:flex-row">
          <BrandLockup size="sm" />
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link to="/terms" className="font-semibold transition hover:text-ink hover:underline">
              Terms &amp; conditions
            </Link>
            <Link to="/login" className="font-semibold transition hover:text-ink hover:underline">
              Sign in
            </Link>
            <span>Made in Ethiopia</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
