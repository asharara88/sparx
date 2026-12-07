import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Mark, Name, NameArabic } from "@/components/Brand";
import { HashSession } from "@/components/HashSession";
import { Reveal } from "@/components/Reveal";
import "./welcome.css";

/**
 * The front door for someone who is not in a home yet (Mido, 10 November: "a good landing
 * page to get a full view on the product"). Signed-out visits to elnunu.com land here
 * (proxy.ts); a family member whose session ran out taps Sign in at the top.
 *
 * Revamped on 7 December at Mido's ask: the page has its own look (welcome.css: midnight,
 * cream, coral and mint, Bricolage Grotesque) and is not held to docs/DESIGN.md or the app's
 * tokens; only the mark and the name stay. Static, no data. The phone pictures are real
 * screens of the app, taken in screenshot mode on a made-up family (Mia, Sara, Omar), never
 * the live family's names; the backdrop and the three role pictures are generated
 * illustrations. It says nothing about a baby's health beyond naming what the app keeps.
 */
export const metadata: Metadata = {
  title: "elnunu: care, together",
  description: "Everyone who looks after your baby, on the same page. Log a feed, a nap or a diaper with one tap, ask the helper in your own words, and the whole family sees the same day.",
  alternates: { canonical: "/welcome" },
  openGraph: {
    title: "elnunu: care, together",
    description: "Everyone who looks after your baby, on the same page.",
    url: "/welcome",
    siteName: "elnunu",
    images: [{ url: "/welcome/og.png", width: 1200, height: 630, alt: "elnunu: everyone who looks after your baby, on the same page" }],
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#14163a" };

const SIGN_UP = "/login?mode=signup";

const FACTS = ["One tap to log", "English, Arabic, Russian", "Any phone, no app store", "Saves without signal", "Invite with a link", "A night screen for 3 am", "No ads"];

export default function Welcome() {
  return (
    <div className="welcome">
      {/* A sign-in link Supabase could not send to /auth/callback lands on the Site URL with the
          session in the hash; "/" now brings a signed-out visitor here, so it is picked up here too. */}
      <HashSession />
      <header className="w-bar">
        <Link href="/welcome" className="w-brand" aria-label="elnunu">
          <Mark size={34} />
          <Name />
        </Link>
        <Link href="/login" className="w-btn w-btn-ghost w-btn-sm">
          Sign in
        </Link>
      </header>

      <main>
        <section className="w-hero">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="w-hero-art" src="/welcome/hero-art.webp" alt="" width={1280} height={720} fetchPriority="high" decoding="async" />
          <div className="w-wrap w-hero-grid">
            <div className="w-hero-copy">
              <p className="w-pill">Care, together.</p>
              <h1 className="w-h1">
                Everyone who looks after your baby, <em>on the same page.</em>
              </h1>
              <p className="w-lead">
                <strong>One tap</strong> logs a feed, a nap or a diaper. Mum, dad, grandma and the nanny all see it on their own phones, the moment it happens.
              </p>
              <div className="w-actions">
                <Link href={SIGN_UP} className="w-btn w-btn-primary">
                  Start your family&apos;s home
                </Link>
                <Link href="/login" className="w-btn w-btn-ghost">
                  Sign in
                </Link>
              </div>
              <p className="w-note">No app store. It runs in the browser and sits on your home screen like an app.</p>
            </div>
            <div className="w-phones">
              <Phone className="w-phone-left" src="/welcome/day.webp" alt="Mia's day: sleep, breastfeeds, bottles and diapers in four tiles, and today's sleep on one bar" />
              <Phone className="w-phone-right" src="/welcome/sleep.webp" alt="Sleep: one big button to say she woke up, and today's naps on a bar from midnight to midnight" />
              <Phone className="w-phone-mid" src="/welcome/home.webp" alt="Home: Mia asleep for 26 minutes, today's wake-up, naps, feeds and diapers, and the four log buttons" priority />
            </div>
          </div>
        </section>

        <div className="w-strip">
          <div className="w-strip-track">
            <ul className="w-strip-set">
              {FACTS.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <ul className="w-strip-set" aria-hidden="true">
              {FACTS.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        </div>

        <section className="w-section">
          <div className="w-wrap">
            <Reveal className="w-head">
              <p className="w-eyebrow">What it does</p>
              <h2 className="w-h2">Less asking. More knowing.</h2>
              <p className="w-sub">No more &ldquo;when did she last eat?&rdquo; in the family group chat. The answer is already on everyone&apos;s phone.</p>
            </Reveal>
            <div className="w-bento">
              <Reveal className="w-card w-card-a" style={tint("--w-peach")}>
                <div className="w-card-text">
                  <span className="w-tag">One tap</span>
                  <h3>Log it with the baby in your other arm.</h3>
                  <p>Tap to start a feed or a nap, tap again to stop. Forgot to press it? Say when it happened instead.</p>
                  <p>No signal in the nursery? It saves on the phone and sends itself later.</p>
                </div>
                <Peek src="/welcome/sleep.webp" alt="Sleep: one big button to say she woke up, today's naps on a bar, and last night's sleep" />
              </Reveal>

              <Reveal className="w-card w-card-b w-card-dark" delay={80}>
                <span className="w-tag">The helper</span>
                <h3>Just say it.</h3>
                <p>Type or speak like you would to a person. It saves the everyday things at once, with Undo, and answers questions about her day. In English, Arabic or Russian.</p>
                <Chat />
              </Reveal>

              <div className="w-row">
                <Reveal className="w-card" style={tint("--w-butter")}>
                  <span className="w-tag">What&apos;s next</span>
                  <h3>See the next nap coming.</h3>
                  <p>Today in four numbers, and the next nap window worked out from her own rhythm.</p>
                  <Peek src="/welcome/day.webp" alt="Mia's day: sleep, breastfeeds, bottles and diapers in four tiles" />
                </Reveal>
                <Reveal className="w-card" style={tint("--w-mint")} delay={80}>
                  <span className="w-tag">Milk</span>
                  <h3>Fridge and freezer, counted.</h3>
                  <p>Every bottle tracked, oldest first, with the days it has left and how long the stash will last.</p>
                  <Peek src="/welcome/milk.webp" alt="Milk: two bottles in the fridge, two in the freezer, and how long it will last" />
                </Reveal>
                <Reveal className="w-card" style={tint("--w-coral")} delay={160}>
                  <span className="w-tag">For the grown-ups</span>
                  <h3>Medals for the hard days.</h3>
                  <p>For pumping goals met and a freezer stash that grows. For the people doing the work, never the baby&apos;s numbers.</p>
                  <Peek src="/welcome/badges.webp" alt="Achievements: medals for pumping goals met in a row and a growing freezer stash" />
                </Reveal>
                <Reveal className="w-card" style={tint("--w-lilac")} delay={240}>
                  <span className="w-tag">At 3 am</span>
                  <h3>One hand, in the dark.</h3>
                  <p>A dark, gentle screen and big buttons where your thumb already is. A simple mode with large text for grandparents.</p>
                  <Peek src="/welcome/home-dark.webp" alt="Home in the night theme: dark, large text and the same four log buttons" />
                </Reveal>
              </div>
            </div>
          </div>
        </section>

        <section className="w-section w-alt">
          <div className="w-wrap">
            <Reveal className="w-head">
              <p className="w-eyebrow">How it works</p>
              <h2 className="w-h2">One link, and the whole family is in.</h2>
            </Reveal>
            <Reveal className="w-steps">
              <div className="w-step">
                <div>
                  <h3>Start your home</h3>
                  <p>It takes about a minute.</p>
                </div>
              </div>
              <div className="w-step">
                <div>
                  <h3>Send a link</h3>
                  <p>To everyone who helps. No passwords to hand out.</p>
                </div>
              </div>
              <div className="w-step">
                <div>
                  <h3>Share the day</h3>
                  <p>Whatever one of you logs, all of you see.</p>
                </div>
              </div>
            </Reveal>
            <div className="w-roles">
              <Role img="/welcome/role-parents.webp" alt="Two parents on a sofa at night, one holding the sleeping baby, the other checking a phone" who="Parents" what="See and change everything, invite people and choose what each one can do." />
              <Role img="/welcome/role-family.webp" alt="Grandparents in an armchair smiling at a phone together" who="Family" what="Grandparents and relatives log, read the day, and use the calendar and the family chat." delay={80} />
              <Role img="/welcome/role-nanny.webp" alt="A nanny holding a happy baby in the nursery, a phone on the table beside her" who="The nanny or helper" what="Clocks in and out, and sees today's calendar and the family chat, in their own language." delay={160} />
            </div>
            <p className="w-after">One tap shows who has the baby right now, and who is home today.</p>
          </div>
        </section>

        <section className="w-section">
          <div className="w-wrap">
            <Reveal className="w-head">
              <p className="w-eyebrow">Grows with your baby</p>
              <h2 className="w-h2">From the first night to the first steps.</h2>
            </Reveal>
            <Reveal className="w-timeline">
              <Tick dot="--w-coral" title="Vaccines" text="On the schedule, with what is due next." />
              <Tick dot="--w-butter" title="Food" text="Meals and new foods from six months, allergens noted." />
              <Tick dot="--w-mint" title="Milestones" text="With photos, and a story of each month." />
              <Tick dot="--w-lilac" title="Medicine" text="Doses, and the gap before the next one." />
              <Tick dot="--w-peach" title="Emergency" text="The number, one tap away." />
            </Reveal>
            <Reveal className="w-private">
              <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
                <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
                <circle cx="12" cy="15.5" r="1.2" fill="currentColor" />
              </svg>
              <div>
                <h3>Your family&apos;s day stays in your family.</h3>
                <p>Only the people you invite can see your home, and every home is kept apart from every other. No ads, and your home is never shown to search engines.</p>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="w-cta">
          <Mark size={64} />
          <h2 className="w-h2">Care, together.</h2>
          <p>Set up your home in a minute, then invite the people who help.</p>
          <div className="w-actions">
            <Link href={SIGN_UP} className="w-btn w-btn-primary">
              Start your family&apos;s home
            </Link>
            <Link href="/login" className="w-btn w-btn-ghost">
              Sign in
            </Link>
          </div>
        </section>
      </main>

      <footer className="w-footer">
        <span className="w-footer-names">
          <Name />
          <NameArabic />
        </span>
        <small>A shared view of your baby&apos;s day.</small>
      </footer>
    </div>
  );
}

function tint(token: string): React.CSSProperties {
  return { "--tint": `var(${token})` } as React.CSSProperties;
}

/* Plain img throughout: the pictures are already small, and next/image would add a server step. */
function Phone({ src, alt, className, priority = false }: { src: string; alt: string; className: string; priority?: boolean }) {
  return (
    <figure className={`w-phone ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={600} height={1298} fetchPriority={priority ? "high" : "auto"} decoding="async" />
    </figure>
  );
}

/** The top of a real screen, rising out of the bottom of a card. */
function Peek({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="w-peek">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={600} height={1298} loading="lazy" decoding="async" />
    </div>
  );
}

/** How talking to the helper looks: the two everyday kinds of message, drawn rather than shot. */
function Chat() {
  return (
    <div className="w-chat" role="img" aria-label="A chat with the helper: a bottle said in plain words is saved at once with Undo, and a question gets a short answer">
      <p className="w-bubble w-bubble-me">120 ml bottle 20 min ago</p>
      <p className="w-bubble w-bubble-them">
        <b>Bottle 120 ml · 14:14</b>
        Saved. <span className="w-undo">Undo</span>
      </p>
      <p className="w-bubble w-bubble-me">How did she sleep last night?</p>
      <p className="w-bubble w-bubble-them">9 h 50 min, longest stretch 5 h 5 min. Three night feeds, no other wake-ups.</p>
    </div>
  );
}

function Role({ img, alt, who, what, delay = 0 }: { img: string; alt: string; who: string; what: string; delay?: number }) {
  return (
    <Reveal className="w-role" delay={delay}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img} alt={alt} width={800} height={600} loading="lazy" decoding="async" />
      <div className="w-role-body">
        <h3>{who}</h3>
        <p>{what}</p>
      </div>
    </Reveal>
  );
}

function Tick({ dot, title, text }: { dot: string; title: string; text: string }) {
  return (
    <div className="w-tick" style={{ "--dot": `var(${dot})` } as React.CSSProperties}>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
