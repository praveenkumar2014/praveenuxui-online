import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Check, CheckCircle2, CreditCard, Loader2, Lock, Megaphone, Sparkles } from "lucide-react";
import { BRAND_NAME } from "@/components/BrandMark";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/types";
import { cn } from "@/utils/cn";

interface PricingPageProps {
  user: User | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onNavigatePath: (path: string) => void;
  onNotify: (msg: string) => void;
}

export function PricingPage({ user, onBack, onRequireAuth, onNavigatePath, onNotify }: PricingPageProps) {
  const [annual, setAnnual] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [sponsorOpen, setSponsorOpen] = useState(false);
  const [spTitle, setSpTitle] = useState("");
  const [spDesc, setSpDesc] = useState("");
  const [spUrl, setSpUrl] = useState("");
  const [spEmail, setSpEmail] = useState(user?.email || "");
  const [spSubmitting, setSpSubmitting] = useState(false);

  const startCheckout = async (plan: "pro_monthly" | "pro_annual" | "sponsor") => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setLoadingPlan(plan);
    try {
      const session = await api.createCheckout(plan);
      if (session.mode === "stripe" && /^https?:\/\//i.test(session.checkoutUrl)) {
        window.location.href = session.checkoutUrl;
      } else {
        onNavigatePath(session.checkoutUrl);
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Could not initiate checkout.");
    } finally {
      setLoadingPlan(null);
    }
  };

  const handleSponsorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSpSubmitting(true);
    try {
      const res = await api.createAd({
        title: spTitle,
        description: spDesc,
        targetUrl: spUrl,
        sponsorEmail: spEmail,
        ctaLabel: "Visit sponsor",
        badge: "Sponsor",
      });
      onNotify(res.message);
      setSponsorOpen(false);
      setSpTitle("");
      setSpDesc("");
      setSpUrl("");
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Could not submit sponsor request.");
    } finally {
      setSpSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 pb-20 pt-8 sm:px-6 lg:px-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
      >
        <ArrowLeft className="size-4" />
        Back to gallery
      </button>

      <header className="mt-8 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-subtle">Pricing &amp; Sponsorships</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-fg sm:text-5xl">
          Upgrade your design workflow
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          Unlock cloud moodboards, gated UI Assets &amp; Templates, higher Agent API rate limits, or sponsor the top banner across {BRAND_NAME}.
        </p>

        <div className="mt-6 inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setAnnual(false)}
            className={cn("h-8 rounded-lg px-3.5 text-xs font-medium transition-colors", !annual ? "bg-surface-3 text-fg" : "text-muted")}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setAnnual(true)}
            className={cn("h-8 rounded-lg px-3.5 text-xs font-medium transition-colors", annual ? "bg-surface-3 text-fg" : "text-muted")}
          >
            Annual · Save 33%
          </button>
        </div>
      </header>

      <div className="mt-10 grid gap-5 lg:grid-cols-3">
        {/* Free */}
        <div className="flex flex-col rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold text-fg">Free</h2>
          <p className="mt-1 text-sm text-muted">Browse &amp; save design inspiration.</p>
          <div className="mt-5 flex items-baseline gap-1">
            <span className="text-4xl font-semibold tracking-tight text-fg">$0</span>
            <span className="text-sm text-subtle">/forever</span>
          </div>
          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-muted">
            {["Full 83+ curated website directory", "Server-side ⌘K full-text search", "Synced bookmarks on sign-in", "60 req/min Agent API limit", "Submit sites for review"].map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-fg" />
                {f}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={user ? onBack : onRequireAuth}
            className="mt-8 h-10 w-full rounded-lg border border-line-strong text-sm font-medium text-fg hover:bg-surface-2"
          >
            {user ? "Current base tier" : "Get started free"}
          </button>
        </div>

        {/* Pro */}
        <div className="relative flex flex-col rounded-2xl border border-fg bg-surface p-6 shadow-2xl shadow-black/25">
          <span className="absolute -top-3 left-6 rounded-full bg-fg px-2.5 py-0.5 text-[11px] font-semibold text-canvas">
            Most popular
          </span>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-fg">Pro</h2>
            <Sparkles className="size-4 text-fg" />
          </div>
          <p className="mt-1 text-sm text-muted">For designers, founders &amp; creative teams.</p>
          <div className="mt-5 flex items-baseline gap-1">
            <span className="text-4xl font-semibold tracking-tight text-fg">${annual ? 8 : 12}</span>
            <span className="text-sm text-subtle">/month{annual ? " (billed $96/yr)" : ""}</span>
          </div>
          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-muted">
            {[
              "Everything in Free",
              "Unlock gated Assets & UI Kits",
              "Unlock Framer & Figma Templates",
              "Unlimited custom moodboard folders",
              "120 req/min Agent API & MCP quota",
              "Color palette & font metadata exports",
            ].map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                {f}
              </li>
            ))}
          </ul>
          {user?.role === "pro" || user?.role === "admin" ? (
            <div className="mt-8 flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-500/15 text-sm font-medium text-emerald-400">
              <CheckCircle2 className="size-4" />
              Active ({user.role})
            </div>
          ) : (
            <button
              type="button"
              disabled={!!loadingPlan}
              onClick={() => startCheckout(annual ? "pro_annual" : "pro_monthly")}
              className="mt-8 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-fg text-sm font-medium text-canvas hover:opacity-90 disabled:opacity-60"
            >
              {loadingPlan ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
              Upgrade to Pro
            </button>
          )}
        </div>

        {/* Sponsor */}
        <div className="flex flex-col rounded-2xl border border-line bg-surface p-6">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-fg">Sponsor Slot</h2>
            <Megaphone className="size-4 text-muted" />
          </div>
          <p className="mt-1 text-sm text-muted">Put your product in the top rotating banner.</p>
          <div className="mt-5 flex items-baseline gap-1">
            <span className="text-4xl font-semibold tracking-tight text-fg">$199</span>
            <span className="text-sm text-subtle">/30 days</span>
          </div>
          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-muted">
            {[
              "Featured above the main inspiration grid",
              "Real-time impression & click tracking",
              "Automatic rotation & expiry dates",
              "Admin-verified sponsor badge",
              "Direct do-follow product link",
            ].map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-fg" />
                {f}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setSponsorOpen((v) => !v)}
            className="mt-8 h-10 w-full rounded-lg border border-line-strong text-sm font-medium text-fg hover:bg-surface-2"
          >
            Submit sponsor campaign
          </button>
        </div>
      </div>

      {sponsorOpen && (
        <form onSubmit={handleSponsorSubmit} className="mx-auto mt-10 max-w-2xl space-y-4 rounded-2xl border border-line bg-surface p-6">
          <h3 className="text-base font-semibold text-fg">Book a sponsor banner slot</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <input
              required
              value={spTitle}
              onChange={(e) => setSpTitle(e.target.value)}
              placeholder="Headline (e.g. Acme UI — 800+ blocks)"
              className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle"
            />
            <input
              required
              type="email"
              value={spEmail}
              onChange={(e) => setSpEmail(e.target.value)}
              placeholder="Sponsor email"
              className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle"
            />
          </div>
          <input
            required
            value={spUrl}
            onChange={(e) => setSpUrl(e.target.value)}
            placeholder="Target URL (https://...)"
            className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle"
          />
          <textarea
            required
            rows={2}
            value={spDesc}
            onChange={(e) => setSpDesc(e.target.value)}
            placeholder="One-sentence sponsor pitch..."
            className="w-full rounded-lg border border-line bg-canvas p-3 text-sm text-fg placeholder:text-subtle"
          />
          <button
            type="submit"
            disabled={spSubmitting}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
          >
            {spSubmitting && <Loader2 className="size-4 animate-spin" />}
            Submit for admin approval
          </button>
        </form>
      )}
    </div>
  );
}

/** Simulated Stripe Checkout page firing /api/billing/webhook to upgrade users.role -> pro */
export function CheckoutPage({
  sessionId,
  onComplete,
  onCancel,
}: {
  sessionId: string;
  onComplete: (user: User) => void;
  onCancel: () => void;
}) {
  const [session, setSession] = useState<{ id: string; plan: string; amount_cents: number; status: string } | null>(null);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    api
      .getBillingSession(sessionId)
      .then((res) => setSession(res.session))
      .catch((e) => setError(e.message || "Session expired"));
  }, [sessionId]);

  const pay = async () => {
    setPaying(true);
    setError(null);
    try {
      const res = await api.completeWebhook(sessionId);
      onComplete(res.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment simulation failed");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-2xl border border-line-strong bg-surface p-6 shadow-2xl">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-subtle">
          <Lock className="size-3.5" />
          Checkout Sandbox (Webhook Simulator)
        </div>
        <h1 className="mt-3 text-xl font-semibold text-fg">Complete your upgrade</h1>
        {session ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-line bg-canvas p-4">
              <div>
                <p className="text-sm font-medium text-fg">{session.plan.replace("_", " ").toUpperCase()}</p>
                <p className="text-xs text-subtle">Session {session.id}</p>
              </div>
              <span className="text-xl font-semibold text-fg">${(session.amount_cents / 100).toFixed(2)}</span>
            </div>
            <p className="text-xs text-muted">
              Clicking below triggers <code className="text-fg">POST /api/billing/webhook</code> with{" "}
              <code className="text-fg">checkout.session.completed</code> to upgrade your database role to{" "}
              <code className="text-fg">pro</code>.
            </p>
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="button"
              disabled={paying}
              onClick={pay}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-fg text-sm font-medium text-canvas hover:opacity-90"
            >
              {paying ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
              Confirm test payment
            </button>
            <button type="button" onClick={onCancel} className="h-9 w-full rounded-lg text-xs text-muted hover:text-fg">
              Cancel and return to Pricing
            </button>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">{error || "Loading checkout session…"}</p>
        )}
      </div>
    </div>
  );
}

/** Gated Assets / Templates view backed by server-side RBAC (/api/resources/:kind). */
export function GatedResourcePage({
  kind,
  user,
  onNavigatePath,
  onRequireAuth,
}: {
  kind: "assets" | "templates";
  user: User | null;
  onNavigatePath: (path: string) => void;
  onRequireAuth: () => void;
}) {
  const unlocked =
    user?.role === "pro" || user?.role === "moderator" || user?.role === "admin" || Boolean(user?.permissions?.includes(`${kind}:read`));
  const [serverItems, setServerItems] = useState<{ id?: string; title: string; meta: string; tag: string; downloadUrl?: string }[] | null>(null);

  useEffect(() => {
    if (!unlocked) {
      setServerItems(null);
      return;
    }
    api
      .getResources(kind)
      .then((res) => setServerItems(res.items))
      .catch(() => setServerItems(null));
  }, [kind, unlocked, user?.id]);

  const fallbackItems =
    kind === "assets"
      ? [
          { title: "Monochrome UI Kit v4", meta: "Figma · 420 components", tag: "UI Kit" },
          { title: "Linear-Style Hairline Icons", meta: "SVG & React · 1,200 icons", tag: "Icons" },
          { title: "Studio Mockup Pack", meta: "MacBook & iPhone · 28 scenes", tag: "Mockups" },
          { title: "Variable Sans & Mono Bundle", meta: "WOFF2 · 12 weights", tag: "Fonts" },
        ]
      : [
          { title: "SaaS Launch Framer Template", meta: "Framer · Dark + Light", tag: "Framer" },
          { title: "Agency Case Study System", meta: "Next.js + Tailwind", tag: "Code" },
          { title: "Design System Docs Template", meta: "Notion + MDX", tag: "Notion" },
          { title: "AI Product Landing Page", meta: "Figma + Webflow", tag: "Figma" },
        ];
  const items = serverItems ?? fallbackItems;

  return (
    <div className="mx-auto max-w-[1160px] px-4 pb-20 pt-8 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-subtle">
            {unlocked ? "Unlocked with Pro" : "Pro Member Library"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg capitalize">{kind}</h1>
          <p className="mt-2 text-sm text-muted">
            Production-ready {kind} curated by {BRAND_NAME}.
          </p>
        </div>
        {!unlocked && (
          <button
            type="button"
            onClick={() => (user ? onNavigatePath("/pricing") : onRequireAuth())}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
          >
            <Sparkles className="size-4" />
            {user ? "Unlock with Pro" : "Sign in to unlock"}
          </button>
        )}
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.title} className="relative overflow-hidden rounded-2xl border border-line bg-surface p-5">
            <div className={cn("transition-all", !unlocked && "blur-[2px] select-none")}>
              <span className="rounded border border-line px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-subtle">
                {item.tag}
              </span>
              <h2 className="mt-4 text-base font-semibold text-fg">{item.title}</h2>
              <p className="mt-1 text-xs text-muted">{item.meta}</p>
              <button
                type="button"
                disabled={!unlocked}
                className="mt-6 h-9 w-full rounded-lg border border-line-strong bg-surface-2 text-xs font-medium text-fg hover:bg-surface-3"
              >
                Download package
              </button>
            </div>
            {!unlocked && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-canvas/40 p-4 text-center">
                <Lock className="size-5 text-fg" />
                <span className="mt-2 text-xs font-medium text-fg">Pro only</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
