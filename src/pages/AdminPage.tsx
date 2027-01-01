import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  FileClock,
  LayoutDashboard,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  ShieldCheck,
  Star,
  Tags,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import { api, ApiError } from "@/lib/api";
import { downloadText } from "@/lib/clipboard";
import { formatCompact, getDomain } from "@/lib/format";
import type { AdBanner, AdminOverview, AuditLog, CategoryDTO, Inspiration, User, UserRole } from "@/types";
import { cn } from "@/utils/cn";

interface AdminPageProps {
  user: User | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  onDataChanged: () => void;
}

type AdminTab = "overview" | "sites" | "categories" | "ads" | "users" | "audit";

export function AdminPage({ user, onBack, onRequireAuth, onNotify, onDataChanged }: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>("sites");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [sites, setSites] = useState<Inspiration[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "published" | "draft">("all");
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [ads, setAds] = useState<AdBanner[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [assignableRoles, setAssignableRoles] = useState<UserRole[]>(["user", "pro", "sponsor", "moderator", "admin"]);
  const [loading, setLoading] = useState(false);

  const isAdmin = user?.role === "admin";
  const canModerate = user?.role === "admin" || user?.role === "moderator";

  // Edit / Create Site modal state
  const [editing, setEditing] = useState<Partial<Inspiration> & { isNew?: boolean } | null>(null);
  const [newCatLabel, setNewCatLabel] = useState("");
  const [newAd, setNewAd] = useState({ title: "", description: "", targetUrl: "", ctaLabel: "Learn more", badge: "Ad" });
  const [capturingId, setCapturingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!canModerate) return;
    setLoading(true);
    try {
      const [ov, st, cats, logsRes] = await Promise.all([
        api.getAdminOverview(),
        api.getSites({ status: statusFilter, limit: 200, sort: "recent" }),
        api.getCategories(),
        api.getAuditLogs(60).catch(() => ({ logs: [] })),
      ]);
      setOverview(ov);
      setSites(st.items);
      setCategories(cats.categories);
      setAuditLogs(logsRes.logs);
      if (isAdmin) {
        const [adRes, usrRes] = await Promise.all([api.getAllAds(), api.getAdminUsers()]);
        setAds(adRes.ads);
        setUsers(usrRes.users);
        if (usrRes.assignableRoles?.length) setAssignableRoles(usrRes.assignableRoles);
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Failed to load admin data");
    } finally {
      setLoading(false);
    }
  }, [canModerate, isAdmin, statusFilter, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!user || !canModerate) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <ShieldCheck className="mx-auto size-10 text-muted" />
        <h1 className="mt-4 text-2xl font-semibold text-fg">Admin access required</h1>
        <p className="mt-2 text-sm text-muted">
          Sign in with an administrator account (use the quick <strong>Admin</strong> demo button in Sign in) to manage sites, moderation queues, categories, and sponsor ads.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-surface-2"
          >
            Back to gallery
          </button>
          <button
            type="button"
            onClick={onRequireAuth}
            className="h-10 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
          >
            Sign in as Admin
          </button>
        </div>
      </div>
    );
  }

  const quickUpdateSite = async (id: string, patch: Partial<Inspiration> & { isFeatured?: boolean }) => {
    try {
      await api.updateSite(id, patch);
      onNotify("Site updated");
      onDataChanged();
      loadAll();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Update failed");
    }
  };

  const deleteSite = async (id: string, title: string) => {
    if (!window.confirm(`Delete "${title}" permanently?`)) return;
    try {
      await api.deleteSite(id);
      onNotify(`Deleted ${title}`);
      onDataChanged();
      loadAll();
    } catch {
      onNotify("Delete failed");
    }
  };

  const triggerCapture = async (id: string) => {
    setCapturingId(id);
    try {
      const res = await api.captureScreenshot(id);
      onNotify(res.message || `Capture complete (${res.mode})`);
      loadAll();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Capture failed");
    } finally {
      setCapturingId(null);
    }
  };

  const saveSiteModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing?.title || !(editing.liveUrl || editing.url)) return;
    try {
      if (editing.isNew) {
        await api.createSite({
          title: editing.title,
          url: editing.liveUrl || editing.url || "",
          description: editing.description || "",
          categories: editing.categories?.length ? editing.categories : ["websites"],
          thumbnailUrl: editing.imageUrl || undefined,
          status: editing.status || "published",
          isFeatured: Boolean(editing.featured),
        });
        onNotify("Site created");
      } else if (editing.id) {
        await api.updateSite(editing.id, {
          title: editing.title,
          url: editing.liveUrl || editing.url,
          description: editing.description,
          categories: editing.categories,
          thumbnailUrl: editing.imageUrl || null,
          status: editing.status,
          isFeatured: Boolean(editing.featured),
        });
        onNotify("Site saved");
      }
      setEditing(null);
      onDataChanged();
      loadAll();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Save failed");
    }
  };

  const addCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatLabel.trim()) return;
    try {
      await api.createCategory({ label: newCatLabel.trim() });
      setNewCatLabel("");
      onNotify("Category added");
      onDataChanged();
      loadAll();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Could not add category");
    }
  };

  const addAdCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAd.title.trim() || !newAd.targetUrl.trim()) return;
    try {
      await api.createAd({ ...newAd, isActive: true });
      setNewAd({ title: "", description: "", targetUrl: "", ctaLabel: "Learn more", badge: "Ad" });
      onNotify("Ad campaign created");
      loadAll();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Could not create campaign");
    }
  };

  const pendingCount = overview?.sites.pendingSites ?? 0;

  return (
    <div className="mx-auto max-w-[1380px] px-4 pb-20 pt-8 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
          >
            <ArrowLeft className="size-4" />
            Gallery
          </button>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-fg">Admin CMS</h1>
            <p className="text-xs text-subtle">Manage submissions, featured badges, categories, and sponsor campaigns.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const data = await api.exportAdminBackup();
                downloadText("praveenuxui-backup.json", JSON.stringify(data, null, 2));
                onNotify("Database backup downloaded");
              } catch {
                onNotify("Backup export failed");
              }
            }}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-fg hover:bg-surface-2"
          >
            <Download className="size-4" />
            Export backup
          </button>
          <button
            type="button"
            onClick={() =>
              setEditing({
                isNew: true,
                title: "",
                liveUrl: "https://",
                description: "",
                categories: ["websites"],
                status: "published",
                featured: false,
              })
            }
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-fg px-3.5 text-sm font-medium text-canvas hover:opacity-90"
          >
            <Plus className="size-4" />
            Add site
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-1 border-b border-line pb-3">
        {(
          [
            { id: "overview", label: "Overview", icon: LayoutDashboard, show: true },
            { id: "sites", label: "Sites & Queue", icon: ShieldCheck, badge: pendingCount > 0 ? pendingCount : undefined, show: true },
            { id: "categories", label: "Categories", icon: Tags, show: isAdmin },
            { id: "ads", label: "Ads & Sponsors", icon: Megaphone, show: isAdmin },
            { id: "users", label: "Users & Roles", icon: Users, show: isAdmin },
            { id: "audit", label: "Audit Logs", icon: FileClock, show: true },
          ] as const
        )
          .filter((t) => t.show)
          .map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors",
              tab === t.id ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <t.icon className="size-4" />
            {t.label}
            {"badge" in t && t.badge !== undefined && (
              <span className="rounded-full bg-amber-500/20 px-1.5 text-[11px] font-semibold text-amber-400">{t.badge}</span>
            )}
          </button>
        ))}
      </div>

      {loading && !overview && (
        <div className="mt-8 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" /> Loading dashboard…
        </div>
      )}

      {/* OVERVIEW */}
      {tab === "overview" && overview && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Published sites", value: overview.sites.publishedSites, sub: `${overview.sites.featuredSites} featured` },
            { label: "Pending review", value: overview.sites.pendingSites, sub: "In moderation queue" },
            { label: "Total views", value: formatCompact(overview.sites.totalViews), sub: `${formatCompact(overview.sites.totalSaves)} saves` },
            {
              label: "Sponsor CTR",
              value: overview.ads.impressions ? `${((overview.ads.clicks / overview.ads.impressions) * 100).toFixed(2)}%` : "0%",
              sub: `${formatCompact(overview.ads.clicks)} / ${formatCompact(overview.ads.impressions)} imps`,
            },
            { label: "Registered users", value: overview.users.totalUsers, sub: `${overview.users.proUsers} Pro subscribers` },
            { label: "Active campaigns", value: overview.ads.activeAds, sub: `${overview.ads.totalAds} total ads` },
            { label: "Total outbound clicks", value: formatCompact(overview.sites.totalClicks), sub: "Across all sites" },
            { label: "Draft entries", value: overview.sites.draftSites, sub: "Unpublished drafts" },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-2xl border border-line bg-surface p-5">
              <p className="text-xs text-subtle">{kpi.label}</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-fg">{kpi.value}</p>
              <p className="mt-1 text-xs text-muted">{kpi.sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* SITES & MODERATION QUEUE */}
      {tab === "sites" && (
        <div className="mt-6">
          <div className="mb-4 flex flex-wrap gap-2">
            {(["all", "pending", "published", "draft"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs font-medium capitalize transition-colors",
                  statusFilter === st ? "border-fg bg-fg text-canvas" : "border-line text-muted hover:text-fg",
                )}
              >
                {st} {st === "pending" && pendingCount > 0 ? `(${pendingCount})` : ""}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-line text-xs text-subtle">
                <tr>
                  <th className="px-4 py-3 font-medium">Site</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Metrics</th>
                  <th className="px-4 py-3 font-medium">Featured</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sites.map((s) => (
                  <tr key={s.id} className="hover:bg-surface-2/50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-fg">{s.title}</div>
                      <div className="text-xs text-subtle">{getDomain(s.liveUrl)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
                          s.status === "published"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : s.status === "pending"
                              ? "bg-amber-500/15 text-amber-400"
                              : "bg-surface-3 text-muted",
                        )}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-muted">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="size-3" /> {formatCompact(s.viewsCount ?? 0)}
                      </span>{" "}
                      · {s.savesCount ?? 0} saves
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => quickUpdateSite(s.id, { isFeatured: !s.featured })}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition-colors",
                          s.featured ? "border-amber-500/40 bg-amber-500/15 text-amber-400" : "border-line text-subtle hover:text-fg",
                        )}
                      >
                        <Star className="size-3" fill={s.featured ? "currentColor" : "none"} />
                        {s.featured ? "Featured" : "Feature"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {s.status !== "published" && (
                          <button
                            type="button"
                            onClick={() => quickUpdateSite(s.id, { status: "published" })}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 text-xs font-medium text-emerald-400 hover:bg-emerald-500/30"
                          >
                            <CheckCircle2 className="size-3.5" />
                            Publish
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={capturingId === s.id}
                          onClick={() => triggerCapture(s.id)}
                          title="Run screenshot capture"
                          className="inline-flex size-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-surface-2 hover:text-fg"
                        >
                          {capturingId === s.id ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(s)}
                          title="Edit site"
                          className="inline-flex size-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-surface-2 hover:text-fg"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSite(s.id, s.title)}
                          title="Delete site"
                          className="inline-flex size-8 items-center justify-center rounded-lg border border-line text-muted hover:bg-surface-2 hover:text-red-400"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CATEGORIES */}
      {tab === "categories" && (
        <div className="mt-6 space-y-6">
          <form onSubmit={addCategory} className="flex max-w-md gap-2">
            <input
              required
              value={newCatLabel}
              onChange={(e) => setNewCatLabel(e.target.value)}
              placeholder="New category label (e.g. SaaS)"
              className="h-10 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-subtle"
            />
            <button type="submit" className="h-10 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90">
              Add
            </button>
          </form>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((c) => (
              <div key={c.slug} className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-fg">{c.label}</p>
                  <p className="text-xs text-subtle">
                    /{c.slug} · {c.count} sites
                  </p>
                </div>
                {c.slug !== "all" && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteCategory(c.slug);
                      onNotify(`Deleted category ${c.label}`);
                      onDataChanged();
                      loadAll();
                    }}
                    className="inline-flex size-7 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-red-400"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ADS & SPONSORS */}
      {tab === "ads" && (
        <div className="mt-6 space-y-6">
          <form onSubmit={addAdCampaign} className="grid gap-3 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2">
            <input
              required
              value={newAd.title}
              onChange={(e) => setNewAd({ ...newAd, title: e.target.value })}
              placeholder="Campaign headline"
              className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
            />
            <input
              required
              value={newAd.targetUrl}
              onChange={(e) => setNewAd({ ...newAd, targetUrl: e.target.value })}
              placeholder="Target URL (https://...)"
              className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
            />
            <input
              value={newAd.description}
              onChange={(e) => setNewAd({ ...newAd, description: e.target.value })}
              placeholder="Short banner description"
              className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm text-fg sm:col-span-2"
            />
            <div className="flex gap-2">
              <input
                value={newAd.ctaLabel}
                onChange={(e) => setNewAd({ ...newAd, ctaLabel: e.target.value })}
                placeholder="CTA label"
                className="h-10 flex-1 rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
              />
              <button type="submit" className="h-10 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90">
                Create ad
              </button>
            </div>
          </form>

          <div className="grid gap-4">
            {ads.map((ad) => {
              const ctr = ad.impressions ? ((ad.clicks / ad.impressions) * 100).toFixed(2) : "0.00";
              return (
                <div key={ad.id} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-fg">{ad.title}</span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                          ad.isActive ? "bg-emerald-500/15 text-emerald-400" : "bg-surface-3 text-subtle",
                        )}
                      >
                        {ad.isActive ? "Active" : "Paused / Pending"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">{ad.description}</p>
                    <p className="mt-2 text-xs tabular-nums text-subtle">
                      {formatCompact(ad.impressions)} impressions · {formatCompact(ad.clicks)} clicks · CTR {ctr}%
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateAd(ad.id, { isActive: !ad.isActive });
                        loadAll();
                      }}
                      className="h-9 rounded-lg border border-line px-3 text-xs font-medium text-fg hover:bg-surface-2"
                    >
                      {ad.isActive ? "Pause" : "Activate"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteAd(ad.id);
                        loadAll();
                      }}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-subtle hover:text-red-400"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* USERS */}
      {tab === "users" && (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-line text-xs text-subtle">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Subscription</th>
                <th className="px-4 py-3 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-fg">{u.name}</div>
                    <div className="text-xs text-subtle">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Role for ${u.email}`}
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={async (e) => {
                        const nextRole = e.target.value as UserRole;
                        try {
                          await api.updateUserRole(u.id, nextRole);
                          onNotify(`Updated ${u.email} role to ${nextRole}`);
                          loadAll();
                        } catch (err) {
                          onNotify(err instanceof ApiError ? err.message : "Failed to change role");
                        }
                      }}
                      className="h-8 rounded-lg border border-line bg-canvas px-2 text-xs font-medium uppercase text-fg disabled:opacity-60"
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-muted">{u.subscriptionStatus}</td>
                  <td className="px-4 py-3 text-xs text-subtle">{u.createdAt.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* AUDIT LOGS */}
      {tab === "audit" && (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-line text-xs text-subtle">
              <tr>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Target</th>
                <th className="px-4 py-3 font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-xs text-subtle">
                    No audit events logged yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono text-xs text-fg">{log.action}</td>
                    <td className="px-4 py-3 text-xs text-muted">{log.actorEmail}</td>
                    <td className="px-4 py-3 text-xs text-subtle">
                      {log.targetType ? `${log.targetType}:${log.targetId}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-subtle">{log.createdAt}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit/Create Site Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <form onSubmit={saveSiteModal} className="w-full max-w-lg space-y-4 rounded-2xl border border-line-strong bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">{editing.isNew ? "Add new site" : `Edit ${editing.title}`}</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-subtle hover:text-fg">
                <X className="size-4" />
              </button>
            </div>
            <input
              required
              value={editing.title || ""}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="Title"
              className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
            />
            <input
              required
              value={editing.liveUrl || editing.url || ""}
              onChange={(e) => setEditing({ ...editing, liveUrl: e.target.value, url: e.target.value })}
              placeholder="https://..."
              className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
            />
            <textarea
              rows={2}
              value={editing.description || ""}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Description"
              className="w-full rounded-lg border border-line bg-canvas p-3 text-sm text-fg"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={editing.status || "published"}
                onChange={(e) => setEditing({ ...editing, status: e.target.value as "draft" | "pending" | "published" })}
                className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
              >
                <option value="published">Published</option>
                <option value="pending">Pending</option>
                <option value="draft">Draft</option>
              </select>
              <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-canvas px-3 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={Boolean(editing.featured)}
                  onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                />
                Featured badge
              </label>
            </div>
            <input
              value={editing.imageUrl || ""}
              onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })}
              placeholder="Thumbnail URL (optional — /api/media/screenshots/... or https://...)"
              className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg"
            />
            <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
              {CATEGORIES.filter((c) => c.slug !== "all").map((c) => {
                  const active = (editing.categories || []).includes(c.slug);
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => {
                        const prev = editing.categories || [];
                        setEditing({
                          ...editing,
                          categories: active ? prev.filter((x) => x !== c.slug) : [...prev, c.slug],
                        });
                      }}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs",
                        active ? "border-fg bg-fg text-canvas" : "border-line text-muted",
                      )}
                    >
                      {c.label}
                    </button>
                  );
                })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-lg border border-line px-4 text-sm text-muted">
                Cancel
              </button>
              <button type="submit" className="h-9 rounded-lg bg-fg px-4 text-sm font-medium text-canvas">
                Save changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
