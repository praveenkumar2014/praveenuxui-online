import type { AdBanner, AdminOverview, AgentToken, AuditLog, CategoryDTO, Collection, Inspiration, ResourceItem, SessionInfo, User, UserRole } from "@/types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, {
    credentials: "include",
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  // Runtime config
  getConfig: () =>
    request<{
      brand: string;
      environment: string;
      demoMode: boolean;
      stripeEnabled: boolean;
      oauth: { google: boolean; github: boolean };
      cdnConfigured: boolean;
    }>("/api/config"),

  // Categories
  getCategories: () => request<{ categories: CategoryDTO[] }>("/api/categories"),
  createCategory: (payload: { label: string; slug?: string; heading?: string; blurb?: string; short?: string }) =>
    request<{ categories: CategoryDTO[] }>("/api/categories", { method: "POST", body: JSON.stringify(payload) }),
  deleteCategory: (slug: string) =>
    request<{ ok: boolean; categories: CategoryDTO[] }>(`/api/categories/${encodeURIComponent(slug)}`, { method: "DELETE" }),

  // Sites
  getSites: (params: { category?: string; sort?: string; q?: string; page?: number; limit?: number; status?: string }) => {
    const p = new URLSearchParams();
    if (params.category) p.set("category", params.category);
    if (params.sort) p.set("sort", params.sort);
    if (params.q) p.set("q", params.q);
    if (params.page) p.set("page", String(params.page));
    if (params.limit) p.set("limit", String(params.limit));
    if (params.status) p.set("status", params.status);
    return request<{
      items: Inspiration[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      counts: Record<string, number>;
    }>(`/api/sites?${p.toString()}`);
  },
  getSite: (idOrSlug: string) =>
    request<{ site: Inspiration; related: Inspiration[] }>(`/api/sites/${encodeURIComponent(idOrSlug)}`),
  createSite: (payload: {
    title: string;
    url: string;
    description?: string;
    categories: string[];
    thumbnailUrl?: string;
    status?: "draft" | "pending" | "published";
    isFeatured?: boolean;
  }) => request<{ site: Inspiration; message: string }>("/api/sites", { method: "POST", body: JSON.stringify(payload) }),
  updateSite: (id: string, payload: Partial<Inspiration> & { url?: string; isFeatured?: boolean; thumbnailUrl?: string | null }) =>
    request<{ site: Inspiration }>(`/api/sites/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteSite: (id: string) =>
    request<{ ok: boolean; id: string }>(`/api/sites/${encodeURIComponent(id)}`, { method: "DELETE" }),
  captureScreenshot: (id: string) =>
    request<{ ok: boolean; mode: string; thumbnailUrl: string | null; message?: string }>(
      `/api/sites/${encodeURIComponent(id)}/capture`,
      { method: "POST" },
    ),

  // Search
  search: (q: string, limit = 8) =>
    request<{ query: string; sites: Inspiration[]; categories: CategoryDTO[]; totalMatches: number }>(
      `/api/search?q=${encodeURIComponent(q)}&limit=${limit}`,
    ),

  // Auth
  me: () => request<{ user: User | null; savedIds: string[]; collections: Collection[] }>("/api/auth/me"),
  login: (payload: { email: string; password: string; guestSavedIds?: string[] }) =>
    request<{ user: User; mergedSaved: number; savedIds: string[]; collections: Collection[] }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  signup: (payload: { name: string; email: string; password: string; guestSavedIds?: string[] }) =>
    request<{ user: User; mergedSaved: number; savedIds: string[]; collections: Collection[] }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  oauth: (provider: "google" | "github", payload: { email?: string; name?: string; guestSavedIds?: string[] }) =>
    request<{ user: User; mergedSaved: number; sandboxOAuth?: boolean; savedIds: string[]; collections: Collection[] }>(
      `/api/auth/oauth/${provider}`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  // Saved & Collections
  getSaved: () => request<{ savedIds: string[]; collections: Collection[] }>("/api/saved"),
  syncSaved: (siteIds: string[]) =>
    request<{ merged: number; savedIds: string[]; collections: Collection[] }>("/api/saved/sync", {
      method: "POST",
      body: JSON.stringify({ siteIds }),
    }),
  saveSite: (siteId: string) =>
    request<{ saved: boolean; savedIds: string[]; collections: Collection[] }>(`/api/saved/${encodeURIComponent(siteId)}`, {
      method: "POST",
    }),
  unsaveSite: (siteId: string) =>
    request<{ saved: boolean; savedIds: string[]; collections: Collection[] }>(`/api/saved/${encodeURIComponent(siteId)}`, {
      method: "DELETE",
    }),
  createCollection: (payload: { name: string; description?: string; isPublic?: boolean }) =>
    request<{ id: string; savedIds: string[]; collections: Collection[] }>("/api/collections", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteCollection: (id: string) =>
    request<{ savedIds: string[]; collections: Collection[] }>(`/api/collections/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  addToCollection: (collectionId: string, siteId: string) =>
    request<{ savedIds: string[]; collections: Collection[] }>(
      `/api/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(siteId)}`,
      { method: "POST" },
    ),
  removeFromCollection: (collectionId: string, siteId: string) =>
    request<{ savedIds: string[]; collections: Collection[] }>(
      `/api/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(siteId)}`,
      { method: "DELETE" },
    ),

  // Billing
  createCheckout: (plan: "pro_monthly" | "pro_annual" | "sponsor") =>
    request<{ sessionId: string; plan: string; amountCents: number; checkoutUrl: string; mode: string }>(
      "/api/billing/checkout",
      { method: "POST", body: JSON.stringify({ plan }) },
    ),
  getBillingSession: (sessionId: string) =>
    request<{ session: { id: string; plan: string; amount_cents: number; status: string } }>(
      `/api/billing/session/${encodeURIComponent(sessionId)}`,
    ),
  completeWebhook: (sessionId: string) =>
    request<{ received: boolean; user: User; plan: string }>("/api/billing/webhook", {
      method: "POST",
      body: JSON.stringify({ sessionId, type: "checkout.session.completed" }),
    }),
  cancelSubscription: () => request<{ user: User }>("/api/billing/cancel", { method: "POST" }),

  // Ads
  getActiveAd: () => request<{ ad: AdBanner | null }>("/api/ads/active"),
  getAllAds: () => request<{ ads: AdBanner[] }>("/api/ads"),
  createAd: (payload: {
    title: string;
    description: string;
    ctaLabel?: string;
    targetUrl: string;
    badge?: string;
    sponsorEmail?: string;
    isActive?: boolean;
    endsAt?: string;
  }) => request<{ id: string; message: string }>("/api/ads", { method: "POST", body: JSON.stringify(payload) }),
  updateAd: (id: string, payload: Partial<AdBanner>) =>
    request<{ ok: boolean }>(`/api/ads/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteAd: (id: string) => request<{ ok: boolean }>(`/api/ads/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Tracking
  trackView: (siteId: string) =>
    request<{ ok: boolean; viewsCount: number }>("/api/track/view", { method: "POST", body: JSON.stringify({ siteId }) }).catch(() => null),
  trackClick: (siteId: string) =>
    request<{ ok: boolean; clicksCount: number }>("/api/track/click", { method: "POST", body: JSON.stringify({ siteId }) }).catch(() => null),
  trackAdClick: (adId: string) =>
    request<{ ok: boolean; clicks: number }>("/api/track/ad-click", { method: "POST", body: JSON.stringify({ adId }) }).catch(() => null),

  // Agent API Keys
  getAgentTokens: () => request<{ tokens: AgentToken[] }>("/api/agent/tokens"),
  createAgentToken: (payload: { label: string; scopes?: string[] }) =>
    request<{ id: string; label: string; prefix: string; secret: string; scopes: string[]; rateLimitPerMin: number }>(
      "/api/agent/tokens",
      { method: "POST", body: JSON.stringify(payload) },
    ),
  revokeAgentToken: (id: string) =>
    request<{ ok: boolean }>(`/api/agent/tokens/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Sessions & RBAC resources
  getSessions: () => request<{ sessions: SessionInfo[] }>("/api/auth/sessions"),
  revokeSession: (id: string) =>
    request<{ ok: boolean }>(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
  revokeOtherSessions: () =>
    request<{ ok: boolean; revoked: number }>("/api/auth/sessions/revoke-others", { method: "POST" }),
  getResources: (kind: "assets" | "templates") =>
    request<{ kind: string; role: UserRole; items: ResourceItem[] }>(`/api/resources/${kind}`),
  getSponsorAds: () => request<{ ads: AdBanner[] }>("/api/sponsor/ads"),

  // Admin
  getAdminOverview: () => request<AdminOverview>("/api/admin/overview"),
  getAdminUsers: () => request<{ users: User[]; assignableRoles: UserRole[] }>("/api/admin/users"),
  updateUserRole: (id: string, role: UserRole) =>
    request<{ user: User }>(`/api/admin/users/${encodeURIComponent(id)}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  getAuditLogs: (limit = 50) => request<{ logs: AuditLog[] }>(`/api/admin/audit-logs?limit=${limit}`),
  exportAdminBackup: () => request<Record<string, unknown>>("/api/admin/export"),
};
