import type { LucideIcon } from "lucide-react";

/** Core card schema for every inspiration entry (backed by API + SQLite/PostgreSQL). */
export interface Inspiration {
  id: string;
  slug?: string;
  title: string;
  imageUrl: string;
  liveUrl: string;
  url?: string;
  categories: string[];
  addedAt: string; // ISO date
  publishedAt?: string | null;
  createdAt?: string;
  popularity: number;
  viewsCount?: number;
  savesCount?: number;
  clicksCount?: number;
  description?: string;
  featured?: boolean;
  isFeatured?: boolean;
  status?: "draft" | "pending" | "published";
  colorPalette?: string[];
  techStack?: string[];
  fonts?: string[];
  ogImageUrl?: string | null;
}

export type SortKey = "recent" | "popular" | "saved";

export interface Category {
  slug: string;
  label: string;
  /** Short label used in tight spaces (rail tooltips, chips). */
  short?: string;
  icon: LucideIcon;
  heading: string;
  blurb: string;
  count?: number;
}

export interface CategoryDTO {
  slug: string;
  label: string;
  short?: string;
  icon: string;
  heading: string;
  blurb: string;
  count: number;
}

export interface ViewState {
  category: string;
  sort: SortKey;
  page: number;
  q: string;
}

export interface ToastMessage {
  id: number;
  message: string;
}

export type UserRole = "user" | "pro" | "sponsor" | "moderator" | "admin";

export interface User {
  id: string;
  email: string;
  name: string;
  oauthProvider?: string | null;
  avatarUrl?: string | null;
  role: UserRole;
  permissions?: string[];
  subscriptionStatus: "free" | "active" | "canceled" | "past_due";
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  prefix: string;
  isCurrent: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface AuditLog {
  id: number;
  actorEmail: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export interface ResourceItem {
  id: string;
  title: string;
  meta: string;
  tag: string;
  downloadUrl: string;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  isPublic: boolean;
  createdAt: string;
  siteIds: string[];
}

export interface AdBanner {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  targetUrl: string;
  badge: string;
  sponsorEmail?: string | null;
  impressions: number;
  clicks: number;
  isActive?: boolean;
  startsAt?: string;
  endsAt?: string | null;
}

export interface AgentToken {
  id: string;
  label: string;
  prefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  requestsCount: number;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AdminOverview {
  sites: {
    totalSites: number;
    publishedSites: number;
    pendingSites: number;
    draftSites: number;
    featuredSites: number;
    totalViews: number;
    totalSaves: number;
    totalClicks: number;
  };
  ads: {
    totalAds: number;
    activeAds: number;
    impressions: number;
    clicks: number;
  };
  users: {
    totalUsers: number;
    proUsers: number;
  };
}
