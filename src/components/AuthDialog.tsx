import { useEffect, useId, useState, type FormEvent } from "react";
import { Loader2, LogIn, ShieldCheck, Sparkles, UserPlus, X } from "lucide-react";
import { BrandMark, BRAND_NAME } from "@/components/BrandMark";
import { Overlay } from "@/components/Overlay";
import { api, ApiError } from "@/lib/api";
import type { Collection, User } from "@/types";
import { cn } from "@/utils/cn";

interface AuthDialogProps {
  open: boolean;
  guestSavedIds: string[];
  onClose: () => void;
  onSuccess: (payload: { user: User; savedIds: string[]; collections: Collection[]; mergedSaved: number }) => void;
  onNotify: (msg: string) => void;
}

export function AuthDialog({ open, guestSavedIds, onClose, onSuccess, onNotify }: AuthDialogProps) {
  const titleId = useId();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(import.meta.env.DEV);

  useEffect(() => {
    if (!open) return;
    api
      .getConfig()
      .then((cfg) => setDemoMode(cfg.demoMode))
      .catch(() => {});
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === "login"
          ? await api.login({ email, password, guestSavedIds })
          : await api.signup({ name, email, password, guestSavedIds });
      onSuccess(res);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleOAuth = async (provider: "google" | "github") => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.oauth(provider, { guestSavedIds });
      onSuccess(res);
      if (res.sandboxOAuth) {
        onNotify(`Signed in via ${provider === "google" ? "Google" : "GitHub"} (local sandbox OAuth)`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "OAuth sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.login({ email: demoEmail, password: demoPassword, guestSavedIds });
      onSuccess(res);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo login failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Overlay
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      containerClassName="flex items-end justify-center p-3 sm:items-center sm:p-4"
      className="w-full max-w-md animate-modal-in rounded-2xl border border-line-strong bg-surface p-6 shadow-2xl shadow-black/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <div>
            <h2 id={titleId} className="text-base font-semibold text-fg">
              {mode === "login" ? `Sign in to ${BRAND_NAME}` : `Create your account`}
            </h2>
            <p className="text-xs text-muted">
              {guestSavedIds.length > 0
                ? `We’ll sync your ${guestSavedIds.length} local saved ${guestSavedIds.length === 1 ? "site" : "sites"} automatically.`
                : "Sync bookmarks, create moodboards, and generate Agent API keys."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="inline-flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-fg"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Mode toggle */}
      <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-canvas p-1">
        {(["login", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={cn(
              "h-8 rounded-lg text-xs font-medium transition-colors",
              mode === m ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
            )}
          >
            {m === "login" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      {/* OAuth buttons */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => handleOAuth("google")}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-canvas text-sm font-medium text-fg transition-colors hover:border-line-strong hover:bg-surface-2 disabled:opacity-50"
        >
          <span className="text-sm font-bold">G</span>
          Google
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => handleOAuth("github")}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-canvas text-sm font-medium text-fg transition-colors hover:border-line-strong hover:bg-surface-2 disabled:opacity-50"
        >
          <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
            <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
          </svg>
          GitHub
        </button>
      </div>

      <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-subtle">
        <span className="h-px flex-1 bg-line" />
        or with email
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === "signup" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted" htmlFor="auth-name">
              Full name
            </label>
            <input
              id="auth-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Praveen Kumar"
              className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-xs font-medium text-muted" htmlFor="auth-email">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted" htmlFor="auth-password">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-fg text-sm font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : mode === "login" ? (
            <LogIn className="size-4" />
          ) : (
            <UserPlus className="size-4" />
          )}
          {mode === "login" ? "Sign in" : "Create account"}
        </button>
      </form>

      {/* Quick demo accounts (automatically hidden when DEMO_MODE=false in production) */}
      {demoMode && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-subtle">Quick demo accounts</p>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin("admin@praveenuxui.online", "admin1234")}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-line bg-canvas px-1.5 text-[11px] text-fg hover:bg-surface-2"
            >
              <ShieldCheck className="size-3 text-subtle" />
              Admin
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin("mod@praveenuxui.online", "mod1234")}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-line bg-canvas px-1.5 text-[11px] text-fg hover:bg-surface-2"
            >
              Mod
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin("pro@praveenuxui.online", "pro1234")}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-line bg-canvas px-1.5 text-[11px] text-fg hover:bg-surface-2"
            >
              <Sparkles className="size-3 text-subtle" />
              Pro
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin("sponsor@praveenuxui.online", "sponsor1234")}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-line bg-canvas px-1.5 text-[11px] text-fg hover:bg-surface-2"
            >
              Sponsor
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin("demo@praveenuxui.online", "demo1234")}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-line bg-canvas px-1.5 text-[11px] text-muted hover:bg-surface-2 hover:text-fg"
            >
              User
            </button>
          </div>
        </div>
      )}
    </Overlay>
  );
}
