import { useId } from "react";
import { Bookmark, FolderHeart, LogOut, Moon, Plug, Plus, Search, ShieldCheck, Sun, X } from "lucide-react";
import { BrandMark, BRAND_NAME } from "@/components/BrandMark";
import { Overlay } from "@/components/Overlay";
import { CATEGORIES } from "@/data/categories";
import type { User } from "@/types";
import { cn } from "@/utils/cn";

interface MobileMenuProps {
  open: boolean;
  user: User | null;
  active: string;
  savedActive: boolean;
  savedCount: number;
  theme: "dark" | "light";
  counts: Record<string, number>;
  hrefFor: (slug: string) => string;
  onClose: () => void;
  onSelect: (slug: string) => void;
  onShowSaved: () => void;
  onOpenSearch: () => void;
  onOpenConnect: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onNavigatePath: (path: string) => void;
  onToggleTheme: () => void;
}

export function MobileMenu(props: MobileMenuProps) {
  const { open, user, active, savedActive, savedCount, theme, counts, hrefFor, onClose, onSelect, onNavigatePath } = props;
  const titleId = useId();

  return (
    <Overlay
      open={open}
      onClose={onClose}
      label="Main menu"
      containerClassName="flex justify-end"
      className="flex h-full w-[min(88vw,380px)] animate-drawer-in flex-col border-l border-line bg-canvas"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-8" />
          <span id={titleId} className="text-[15px] font-semibold tracking-tight">
            {BRAND_NAME}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <button
          type="button"
          onClick={() => {
            onClose();
            props.onOpenSearch();
          }}
          className="flex h-10 w-full items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-subtle"
        >
          <Search className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Search sites…
        </button>

        <button
          type="button"
          onClick={props.onShowSaved}
          aria-pressed={savedActive}
          className={cn(
            "mt-3 flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors",
            savedActive ? "bg-surface-3 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
          )}
        >
          <Bookmark className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Saved
          <span className="ml-auto text-xs tabular-nums text-subtle">{savedCount}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onNavigatePath("/collections");
          }}
          className="mt-1 flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <FolderHeart className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Collections &amp; Moodboards
        </button>

        <p className="mb-2 mt-6 px-3 text-[11px] font-medium uppercase tracking-wider text-subtle">Inspiration</p>
        <nav aria-label="Categories">
          <ul className="flex flex-col gap-0.5">
            {CATEGORIES.map((c) => {
              const isActive = c.slug === active;
              return (
                <li key={c.slug}>
                  <a
                    href={hrefFor(c.slug)}
                    aria-current={isActive ? "page" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      onSelect(c.slug);
                    }}
                    className={cn(
                      "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                      isActive ? "bg-surface-3 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
                    )}
                  >
                    <c.icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                    {c.label}
                    <span className="ml-auto text-xs tabular-nums text-subtle">{counts[c.slug] ?? 0}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <p className="mb-2 mt-6 px-3 text-[11px] font-medium uppercase tracking-wider text-subtle">More</p>
        <ul className="flex flex-col gap-0.5">
          {[
            { label: "Submit website", path: "/submit", icon: Plus },
            { label: "Assets", path: "/assets" },
            { label: "Templates", path: "/templates" },
            { label: "Pricing & Sponsors", path: "/pricing" },
            ...(user?.role === "admin" ? [{ label: "Admin CMS", path: "/admin", icon: ShieldCheck }] : []),
          ].map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigatePath(item.path);
                }}
                className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                {item.icon && <item.icon className="size-4" />}
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2 border-t border-line p-4">
        <button
          type="button"
          onClick={props.onToggleTheme}
          className="flex h-10 items-center gap-3 rounded-lg border border-line px-3 text-sm text-fg hover:bg-surface-2"
        >
          {theme === "dark" ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              props.onOpenConnect();
            }}
            className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line text-sm font-medium text-fg hover:bg-surface-2"
          >
            <Plug className="size-4" strokeWidth={1.75} aria-hidden="true" />
            Agent API
          </button>
          {user ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                props.onLogout();
              }}
              className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line text-sm font-medium text-red-400 hover:bg-surface-2"
            >
              <LogOut className="size-4" />
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                props.onOpenAuth();
              }}
              className="h-10 rounded-lg bg-fg text-sm font-medium text-canvas hover:opacity-90"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}
