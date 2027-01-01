import { useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from "react";
import {
  Bookmark,
  FolderHeart,
  Layers,
  LayoutTemplate,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import type { User } from "@/types";
import { cn } from "@/utils/cn";

interface SidebarRailProps {
  expanded: boolean;
  user: User | null;
  active: string;
  activeRoute: string;
  savedActive: boolean;
  savedCount: number;
  counts: Record<string, number>;
  hrefFor: (slug: string) => string;
  onToggle: () => void;
  onSelect: (slug: string) => void;
  onOpenSearch: () => void;
  onShowSaved: () => void;
  onNavigatePath: (path: string) => void;
}

interface Tip {
  label: string;
  top: number;
}

const can = (user: User | null, perm: string) => {
  if (!user) return false;
  if (user.permissions) return user.permissions.includes(perm);
  if (user.role === "admin") return true;
  if (perm === "sites:moderate") return user.role === "moderator";
  if (perm === "assets:read" || perm === "templates:read") return user.role === "pro" || user.role === "moderator";
  if (perm === "ads:own:read") return user.role === "sponsor";
  return false;
};

export function SidebarRail({
  expanded,
  user,
  active,
  activeRoute,
  savedActive,
  savedCount,
  counts,
  hrefFor,
  onToggle,
  onSelect,
  onOpenSearch,
  onShowSaved,
  onNavigatePath,
}: SidebarRailProps) {
  const [tip, setTip] = useState<Tip | null>(null);

  const showTip = (label: string) => (e: SyntheticEvent<HTMLElement>) => {
    if (expanded) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2 });
  };
  const hideTip = () => setTip(null);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-rail-item]"));
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (idx === -1) return;
    e.preventDefault();
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (idx + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  const tipHandlers = (label: string) => ({
    onMouseEnter: showTip(label),
    onMouseLeave: hideTip,
    onFocus: showTip(label),
    onBlur: hideTip,
  });

  const isPro = can(user, "assets:read");
  const isSponsor = can(user, "ads:own:read");
  const isModOrAdmin = can(user, "sites:moderate");

  return (
    <aside
      aria-label="Sidebar"
      onKeyDown={onKeyDown}
      className={cn(
        "fixed bottom-0 left-0 top-14 z-30 hidden flex-col border-r border-line bg-canvas transition-[width] duration-300 ease-out lg:flex",
        expanded ? "w-60" : "w-[68px]",
      )}
    >
      <div className="flex flex-col gap-1 p-3">
        <RailControl
          icon={expanded ? PanelLeftClose : PanelLeftOpen}
          label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          expanded={expanded}
          onClick={onToggle}
          ariaExpanded={expanded}
          {...tipHandlers(expanded ? "Collapse sidebar" : "Expand sidebar")}
        />
        <RailControl
          icon={Search}
          label="Search"
          hint="⌘K"
          expanded={expanded}
          onClick={onOpenSearch}
          {...tipHandlers("Search  ⌘K")}
        />
      </div>
      <div className="mx-3 h-px bg-line" />

      <nav aria-label="Categories" className="no-scrollbar min-h-0 flex-1 overflow-y-auto p-3" onScroll={hideTip}>
        <ul className="flex flex-col gap-0.5">
          {CATEGORIES.map((c) => (
            <li key={c.slug}>
              <RailControl
                icon={c.icon}
                label={c.label}
                href={hrefFor(c.slug)}
                active={activeRoute === "home" && active === c.slug && !savedActive}
                count={counts[c.slug] ?? 0}
                expanded={expanded}
                onClick={(e) => {
                  e.preventDefault();
                  onSelect(c.slug);
                }}
                {...tipHandlers(c.label)}
              />
            </li>
          ))}
        </ul>

        {/* Universal Role-Aware Workspace Navigation (Left Side) */}
        <div className="my-3 h-px bg-line" />
        {expanded && (
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Workspace {user ? `· ${user.role}` : "· guest"}
          </p>
        )}
        <ul className="flex flex-col gap-0.5">
          <li>
            <RailControl
              icon={Bookmark}
              label="Saved"
              active={activeRoute === "home" && savedActive}
              count={savedCount}
              badge={!expanded && savedCount > 0 ? savedCount : undefined}
              expanded={expanded}
              onClick={onShowSaved}
              {...tipHandlers(`Saved (${savedCount})`)}
            />
          </li>
          <li>
            <RailControl
              icon={FolderHeart}
              label="Collections"
              active={activeRoute === "collections"}
              expanded={expanded}
              onClick={() => onNavigatePath("/collections")}
              {...tipHandlers("Collections & Moodboards")}
            />
          </li>
          <li>
            <RailControl
              icon={Plus}
              label="Submit site"
              active={activeRoute === "submit"}
              expanded={expanded}
              onClick={() => onNavigatePath("/submit")}
              {...tipHandlers("Submit a website")}
            />
          </li>
          <li>
            <RailControl
              icon={Layers}
              label="Assets"
              hint={isPro ? "PRO" : undefined}
              active={activeRoute === "assets"}
              expanded={expanded}
              onClick={() => onNavigatePath("/assets")}
              {...tipHandlers(isPro ? "Assets (Unlocked)" : "Assets (Pro)")}
            />
          </li>
          <li>
            <RailControl
              icon={LayoutTemplate}
              label="Templates"
              hint={isPro ? "PRO" : undefined}
              active={activeRoute === "templates"}
              expanded={expanded}
              onClick={() => onNavigatePath("/templates")}
              {...tipHandlers(isPro ? "Templates (Unlocked)" : "Templates (Pro)")}
            />
          </li>
          {isSponsor && (
            <li>
              <RailControl
                icon={Megaphone}
                label="Sponsor ads"
                active={activeRoute === "sponsor"}
                expanded={expanded}
                onClick={() => onNavigatePath("/sponsor")}
                {...tipHandlers("Sponsor Ad Console")}
              />
            </li>
          )}
          {isModOrAdmin && (
            <li>
              <RailControl
                icon={ShieldCheck}
                label={user?.role === "admin" ? "Admin CMS" : "Review Queue"}
                active={activeRoute === "admin"}
                expanded={expanded}
                onClick={() => onNavigatePath("/admin")}
                {...tipHandlers(user?.role === "admin" ? "Admin CMS" : "Moderation Queue")}
              />
            </li>
          )}
          {!isPro && (
            <li>
              <RailControl
                icon={Sparkles}
                label="Upgrade Pro"
                active={activeRoute === "pricing"}
                expanded={expanded}
                onClick={() => onNavigatePath("/pricing")}
                {...tipHandlers("Upgrade to Pro")}
              />
            </li>
          )}
        </ul>
      </nav>

      {tip && !expanded && (
        <div
          role="tooltip"
          style={{ top: tip.top }}
          className="pointer-events-none fixed left-[76px] z-50 -translate-y-1/2 animate-fade-in whitespace-pre rounded-md border border-line-strong bg-surface px-2 py-1 text-xs font-medium text-fg shadow-lg shadow-black/30"
        >
          {tip.label}
        </div>
      )}
    </aside>
  );
}

interface RailControlProps {
  icon: LucideIcon;
  label: string;
  expanded: boolean;
  href?: string;
  active?: boolean;
  count?: number;
  badge?: number;
  hint?: string;
  ariaExpanded?: boolean;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  onMouseEnter: (e: SyntheticEvent<HTMLElement>) => void;
  onMouseLeave: () => void;
  onFocus: (e: SyntheticEvent<HTMLElement>) => void;
  onBlur: () => void;
}

function RailControl({ icon: Icon, label, expanded, href, active, count, badge, hint, ariaExpanded, ...handlers }: RailControlProps) {
  const className = cn(
    "relative flex h-10 w-full items-center rounded-xl text-left transition-colors",
    active
      ? "bg-surface-3 text-fg shadow-[inset_0_0_0_1px_var(--line-strong)]"
      : "text-muted hover:bg-surface-2 hover:text-fg",
  );
  const content = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center">
        <Icon className="size-[18px]" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
      </span>
      <span className={cn("min-w-0 flex-1 truncate text-sm", expanded ? "" : "sr-only", active && "font-medium")}>{label}</span>
      {expanded && hint && (
        <kbd className="mr-2.5 rounded border border-line px-1.5 font-sans text-[10px] font-semibold text-subtle">{hint}</kbd>
      )}
      {expanded && count !== undefined && (
        <span className="mr-3 text-xs tabular-nums text-subtle">{count}</span>
      )}
      {badge !== undefined && (
        <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-fg px-1 text-center text-[10px] font-semibold leading-4 text-canvas">
          {badge}
        </span>
      )}
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        data-rail-item
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={className}
        {...handlers}
      >
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      data-rail-item
      aria-label={label}
      aria-expanded={ariaExpanded}
      aria-pressed={active === undefined ? undefined : active}
      className={className}
      {...handlers}
    >
      {content}
    </button>
  );
}
