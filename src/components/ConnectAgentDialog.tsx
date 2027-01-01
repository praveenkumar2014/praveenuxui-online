import { useEffect, useId, useMemo, useState } from "react";
import { Check, Copy, Download, FileText, KeyRound, Loader2, Plug, Plus, Terminal, Trash2, X } from "lucide-react";
import { BRAND_NAME } from "@/components/BrandMark";
import { Overlay } from "@/components/Overlay";
import { CATEGORY_MAP } from "@/data/categories";
import { api, ApiError } from "@/lib/api";
import { copyText, downloadText } from "@/lib/clipboard";
import type { AgentToken, Inspiration, User } from "@/types";
import { cn } from "@/utils/cn";

interface ConnectAgentDialogProps {
  open: boolean;
  user: User | null;
  saved: Inspiration[];
  all: Inspiration[];
  onClose: () => void;
  onRequireAuth: () => void;
  onNotify: (message: string) => void;
}

export function ConnectAgentDialog({
  open,
  user,
  saved,
  all,
  onClose,
  onRequireAuth,
  onNotify,
}: ConnectAgentDialogProps) {
  const titleId = useId();
  const [tab, setTab] = useState<"export" | "api">("api");
  const [tokens, setTokens] = useState<AgentToken[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [newLabel, setNewLabel] = useState("Cursor MCP Agent");
  const [creating, setCreating] = useState(false);
  const [freshSecret, setFreshSecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const source = saved.length ? saved : all;
  const scope = saved.length
    ? `${saved.length} saved ${saved.length === 1 ? "site" : "sites"}`
    : `all ${all.length} sites (nothing saved yet)`;

  useEffect(() => {
    if (!open || !user) return;
    setLoadingTokens(true);
    api
      .getAgentTokens()
      .then((res) => setTokens(res.tokens))
      .catch(() => {})
      .finally(() => setLoadingTokens(false));
  }, [open, user]);

  const payload = useMemo(
    () =>
      source.map((i) => ({
        title: i.title,
        url: i.liveUrl,
        categories: i.categories.map((c) => CATEGORY_MAP[c]?.label ?? c),
        addedAt: i.addedAt,
        description: i.description ?? "",
      })),
    [source],
  );
  const json = useMemo(
    () => JSON.stringify({ source: BRAND_NAME, exportedAt: new Date().toISOString().slice(0, 10), items: payload }, null, 2),
    [payload],
  );
  const prompt = useMemo(
    () =>
      [
        `Here is my web design inspiration board from ${BRAND_NAME}. Use it as visual direction for the site we are building:`,
        "",
        ...payload.map((p) => `- ${p.title} (${p.url}) — ${p.categories.join(", ")}. ${p.description}`),
      ].join("\n"),
    [payload],
  );

  const origin = typeof window !== "undefined" ? window.location.origin : "https://praveenuxui.online";
  const activeTokenExample = freshSecret || "pk_praveen_YOUR_API_KEY";
  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        praveenuxui: {
          url: `${origin}/api/v1/agent/mcp`,
          headers: { Authorization: `Bearer ${activeTokenExample}` },
        },
      },
    },
    null,
    2,
  );
  const curlCmd = `curl -H "Authorization: Bearer ${activeTokenExample}" "${origin}/api/v1/agent/sites?category=ai&limit=10"`;

  const copy = async (text: string, label: string, key?: string) => {
    const ok = await copyText(text);
    onNotify(ok ? `${label} copied to clipboard` : "Clipboard unavailable — try downloading instead");
    if (ok && key) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const handleCreateToken = async () => {
    if (!newLabel.trim()) return;
    setCreating(true);
    try {
      const created = await api.createAgentToken({ label: newLabel.trim(), scopes: ["sites:read", "saved:read"] });
      setFreshSecret(created.secret);
      const list = await api.getAgentTokens();
      setTokens(list.tokens);
      onNotify("API key generated — copy it now (shown only once)");
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Failed to create API key");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await api.revokeAgentToken(id);
      setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, revokedAt: new Date().toISOString() } : t)));
      onNotify("API key revoked");
    } catch {
      onNotify("Failed to revoke key");
    }
  };

  return (
    <Overlay
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      containerClassName="flex items-end justify-center p-3 sm:items-center sm:p-4"
      className="max-h-[90vh] w-full max-w-2xl animate-modal-in overflow-y-auto rounded-2xl border border-line-strong bg-surface p-5 shadow-2xl shadow-black/50 sm:p-6"
    >
      <div className="flex items-start gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-fg">
          <Plug className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-base font-semibold text-fg">
            Connect an AI agent
          </h2>
          <p className="mt-1 text-sm text-muted">
            Power Claude, Cursor, or custom MCP agents with scoped API keys to <code className="text-xs text-fg">/api/v1/agent/sites</code>, or export your collection directly.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="-mr-1 -mt-1 inline-flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-fg"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-canvas p-1">
        <button
          type="button"
          onClick={() => setTab("api")}
          className={cn(
            "inline-flex h-8 items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors",
            tab === "api" ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
          )}
        >
          <KeyRound className="size-3.5" />
          API Keys &amp; MCP
        </button>
        <button
          type="button"
          onClick={() => setTab("export")}
          className={cn(
            "inline-flex h-8 items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors",
            tab === "export" ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
          )}
        >
          <FileText className="size-3.5" />
          Export JSON / Prompt
        </button>
      </div>

      {tab === "api" ? (
        <div className="mt-5 space-y-5">
          {!user ? (
            <div className="rounded-xl border border-line bg-canvas p-5 text-center">
              <KeyRound className="mx-auto size-6 text-muted" />
              <p className="mt-2 text-sm font-medium text-fg">Sign in to manage scoped API tokens</p>
              <p className="mt-1 text-xs text-muted">
                Generate revocable keys, monitor request usage and rate limits, and connect your saved moodboards to AI agents.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireAuth();
                }}
                className="mt-4 inline-flex h-9 items-center rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
              >
                Sign in to create API key
              </button>
            </div>
          ) : (
            <>
              {/* Create token */}
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Token label (e.g. Cursor MCP)"
                  className="h-9 flex-1 rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
                />
                <button
                  type="button"
                  disabled={creating || !newLabel.trim()}
                  onClick={handleCreateToken}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-fg px-3.5 text-sm font-medium text-canvas hover:opacity-90 disabled:opacity-60"
                >
                  {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  Generate key
                </button>
              </div>

              {freshSecret && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-400">New secret key (copy now — shown once):</span>
                    <button
                      type="button"
                      onClick={() => copy(freshSecret, "API key", "secret")}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 px-2 py-0.5 text-xs text-emerald-300 hover:bg-emerald-500/10"
                    >
                      {copiedKey === "secret" ? <Check className="size-3" /> : <Copy className="size-3" />}
                      Copy
                    </button>
                  </div>
                  <code className="mt-1.5 block break-all font-mono text-xs text-fg">{freshSecret}</code>
                </div>
              )}

              {/* Token list */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-subtle">
                  <span>Your API tokens</span>
                  <span>Rate limit: {user.role === "pro" || user.role === "admin" ? 120 : 60} req/min</span>
                </div>
                {loadingTokens ? (
                  <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
                ) : tokens.length === 0 ? (
                  <p className="rounded-xl border border-line bg-canvas px-4 py-3 text-xs text-muted">
                    No API tokens yet. Generate one above to query <code className="text-fg">/api/v1/agent/sites</code>.
                  </p>
                ) : (
                  <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
                    {tokens.map((t) => (
                      <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-fg">{t.label}</span>
                            {t.revokedAt ? (
                              <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] text-red-400">Revoked</span>
                            ) : (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-400">Active</span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-subtle">
                            {t.prefix}•••••••• · {t.requestsCount} requests · {t.rateLimitPerMin}/min
                          </div>
                        </div>
                        {!t.revokedAt && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(t.id)}
                            aria-label={`Revoke ${t.label}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-red-400"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* MCP & curl config */}
              <div className="grid gap-3">
                <div className="overflow-hidden rounded-xl border border-line bg-canvas">
                  <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[11px] text-subtle">
                    <span className="flex items-center gap-1.5 font-mono">
                      <Plug className="size-3" /> mcp.json
                    </span>
                    <button type="button" onClick={() => copy(mcpConfig, "MCP config", "mcp")} className="text-muted hover:text-fg">
                      {copiedKey === "mcp" ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <pre className="max-h-36 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-muted">{mcpConfig}</pre>
                </div>
                <div className="overflow-hidden rounded-xl border border-line bg-canvas">
                  <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[11px] text-subtle">
                    <span className="flex items-center gap-1.5 font-mono">
                      <Terminal className="size-3" /> Test endpoint
                    </span>
                    <button type="button" onClick={() => copy(curlCmd, "curl command", "curl")} className="text-muted hover:text-fg">
                      {copiedKey === "curl" ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-[11px] text-muted">{curlCmd}</pre>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="mt-5">
          <div className="overflow-hidden rounded-xl border border-line bg-canvas">
            <div className="flex items-center justify-between border-b border-line px-3 py-2 text-xs text-subtle">
              <span className="font-mono">praveenuxui-collection.json</span>
              <span>{scope}</span>
            </div>
            <pre className="max-h-52 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-muted">{json}</pre>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copy(prompt, "Agent prompt")}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-fg px-3.5 text-sm font-medium text-canvas hover:opacity-90"
            >
              <FileText className="size-4" aria-hidden="true" />
              Copy as prompt
            </button>
            <button
              type="button"
              onClick={() => copy(json, "JSON")}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3.5 text-sm font-medium text-fg hover:bg-surface-2"
            >
              <Copy className="size-4" aria-hidden="true" />
              Copy JSON
            </button>
            <button
              type="button"
              onClick={() => {
                downloadText("praveenuxui-collection.json", json);
                onNotify("Download started");
              }}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3.5 text-sm font-medium text-fg hover:bg-surface-2"
            >
              <Download className="size-4" aria-hidden="true" />
              Download
            </button>
          </div>
        </div>
      )}
    </Overlay>
  );
}
