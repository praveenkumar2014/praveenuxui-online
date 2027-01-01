import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Laptop, Loader2, LogOut, Megaphone, Shield, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCompact } from "@/lib/format";
import type { AdBanner, SessionInfo, User } from "@/types";

export function SessionsPage({
  user,
  onBack,
  onRequireAuth,
  onNotify,
}: {
  user: User | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
}) {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await api.getSessions();
      setSessions(res.sessions);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Could not load active sessions");
    } finally {
      setLoading(false);
    }
  }, [user, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <Shield className="mx-auto size-10 text-muted" />
        <h1 className="mt-4 text-xl font-semibold text-fg">Sign in to manage sessions</h1>
        <button type="button" onClick={onRequireAuth} className="mt-5 h-10 rounded-lg bg-fg px-4 text-sm font-medium text-canvas">
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
      >
        <ArrowLeft className="size-4" />
        Back
      </button>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Sessions &amp; Security</h1>
          <p className="mt-1 text-sm text-muted">
            Role: <span className="font-semibold uppercase text-fg">{user.role}</span> · {user.permissions?.length ?? 0} active permissions
          </p>
        </div>
        {sessions.length > 1 && (
          <button
            type="button"
            onClick={async () => {
              const res = await api.revokeOtherSessions();
              onNotify(`Revoked ${res.revoked} other session(s)`);
              load();
            }}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-red-400 hover:bg-surface-2"
          >
            <LogOut className="size-3.5" />
            Sign out other devices
          </button>
        )}
      </header>

      <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-fg">Resolved Permissions</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(user.permissions || []).map((p) => (
            <span key={p} className="rounded-md border border-line bg-canvas px-2 py-0.5 font-mono text-[11px] text-muted">
              {p}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-wider text-subtle">
          Active sessions ({sessions.length})
        </div>
        {loading ? (
          <div className="flex items-center gap-2 p-5 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <Laptop className="size-4 text-muted" />
                  <div>
                    <p className="text-sm font-medium text-fg">
                      Session <code className="text-xs text-muted">{s.prefix}…</code>{" "}
                      {s.isCurrent && (
                        <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-400">
                          Current
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-subtle">
                      Started {s.createdAt.slice(0, 10)} · Expires {s.expiresAt.slice(0, 10)}
                    </p>
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.revokeSession(s.id);
                      onNotify("Session revoked");
                      load();
                    }}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-red-400"
                    aria-label="Revoke session"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function SponsorPage({
  user,
  onBack,
  onRequireAuth,
  onNavigatePath,
}: {
  user: User | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onNavigatePath: (path: string) => void;
}) {
  const [ads, setAds] = useState<AdBanner[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api
      .getSponsorAds()
      .then((res) => setAds(res.ads))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Sponsor access required"))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user || (user.role !== "sponsor" && user.role !== "admin")) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <Megaphone className="mx-auto size-10 text-muted" />
        <h1 className="mt-4 text-xl font-semibold text-fg">Sponsor Console</h1>
        <p className="mt-2 text-sm text-muted">
          Sponsor or Admin role required to view campaign impressions, clicks, and CTR analytics.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" onClick={() => onNavigatePath("/pricing")} className="h-10 rounded-lg border border-line px-4 text-sm text-fg">
            Book a slot
          </button>
          <button type="button" onClick={onRequireAuth} className="h-10 rounded-lg bg-fg px-4 text-sm font-medium text-canvas">
            Sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
      >
        <ArrowLeft className="size-4" />
        Back
      </button>
      <header className="mt-6">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Sponsor Ad Console</h1>
        <p className="mt-1 text-sm text-muted">Live campaign performance for {user.email}.</p>
      </header>
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      {loading ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" /> Loading campaigns…
        </div>
      ) : ads.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
          No sponsor campaigns linked to {user.email} yet.
        </p>
      ) : (
        <div className="mt-6 grid gap-4">
          {ads.map((ad) => {
            const ctr = ad.impressions ? ((ad.clicks / ad.impressions) * 100).toFixed(2) : "0.00";
            return (
              <div key={ad.id} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-fg">{ad.title}</h2>
                  <span className="rounded bg-surface-3 px-2 py-0.5 text-[11px] font-medium uppercase text-fg">
                    {ad.isActive ? "Active" : "Paused"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">{ad.description}</p>
                <dl className="mt-4 grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-line bg-canvas p-3">
                    <dt className="text-xs text-subtle">Impressions</dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-fg">{formatCompact(ad.impressions)}</dd>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3">
                    <dt className="text-xs text-subtle">Clicks</dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-fg">{formatCompact(ad.clicks)}</dd>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3">
                    <dt className="text-xs text-subtle">CTR</dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-fg">{ctr}%</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
