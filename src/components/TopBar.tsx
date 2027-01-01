import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import {
  AppWindow,
  Bookmark,
  Box,
  ChevronDown,
  FolderHeart,
  Frame,
  Gem,
  Globe,
  ImageIcon,
  Layers,
  LayoutTemplate,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Palette,
  PanelsTopLeft,
  Plug,
  Plus,
  Rows3,
  Search,
  Shapes,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stamp,
  Sun,
  Type,
  User as UserIcon,
  type LucideIcon,
} from "lucide-react";
import { BrandMark, BRAND_NAME } from "@/components/BrandMark";
import type { User } from "@/types";
import { cn } from "@/utils/cn";

interface MenuItem {
  icon: LucideIcon;
  title: string;
  desc: string;
  category?: string;
  route?: string;
  action?: "saved";
}

interface MenuDef {
  id: string;
  label: string;
  items: MenuItem[];
}

const MENUS: MenuDef[] = [
  {
    id: "assets",
    label: "Assets",
    items: [
      { icon: Shapes, title: "Icons", desc: "24,000+ pixel-perfect icons", route: "/assets" },
      { icon: Layers, title: "UI Kits", desc: "Production-ready Figma systems", route: "/assets" },
      { icon: Box, title: "3D Assets", desc: "Objects and renders in every style", route: "/assets" },
      { icon: Smartphone, title: "Mockups", desc: "Devices, scenes and packaging", route: "/assets" },
      { icon: Type, title: "Fonts", desc: "Curated typefaces for the web", route: "/assets" },
      { icon: Palette, title: "Illustrations", desc: "Characters, scenes and spots", route: "/assets" },
    ],
  },
  {
    id: "templates",
    label: "Templates",
    items: [
      { icon: LayoutTemplate, title: "Framer templates", desc: "Launch-ready sites in minutes", route: "/templates" },
      { icon: Frame, title: "Figma templates", desc: "Editable landing page systems", route: "/templates" },
      { icon: Globe, title: "Webflow templates", desc: "CMS-powered and responsive", route: "/templates" },
      { icon: AppWindow, title: "Notion templates", desc: "Docs, wikis and trackers", route: "/templates" },
      { icon: Gem, title: "Bundles", desc: "Everything under one license", route: "/pricing" },
    ],
  },
  {
    id: "inspiration",
    label: "Inspiration",
    items: [
      { icon: Globe, title: "Websites", desc: "Full landing pages and sites", category: "websites" },
      { icon: Rows3, title: "Sections", desc: "Heroes, pricing, features", category: "sections" },
      { icon: PanelsTopLeft, title: "Interface", desc: "Dashboards and product UI", category: "interface" },
      { icon: Stamp, title: "Branding", desc: "Identity-led experiences", category: "branding" },
      { icon: ImageIcon, title: "OG Images", desc: "Social share cards", category: "og-images" },
      { icon: Bookmark, title: "Saved", desc: "Your personal collection", action: "saved" },
    ],
  },
];

const iconBtn =
  "inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg";

interface TopBarProps {
  theme: "dark" | "light";
  user: User | null;
  savedCount: number;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenMobileMenu: () => void;
  onOpenConnect: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onSelectCategory: (slug: string) => void;
  onShowSaved: () => void;
  onNavigatePath: (path: string) => void;
  onHome: () => void;
}

export function TopBar(props: TopBarProps) {
  const {
    theme,
    user,
    savedCount,
    onToggleTheme,
    onOpenSearch,
    onOpenMobileMenu,
    onOpenConnect,
    onOpenAuth,
    onLogout,
    onNavigatePath,
    onHome,
  } = props;
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [accountOpen]);

  const handleItem = (item: MenuItem) => {
    setOpenMenu(null);
    if (item.category) props.onSelectCategory(item.category);
    else if (item.action === "saved") props.onShowSaved();
    else if (item.route) onNavigatePath(item.route);
  };

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-line bg-canvas/95 backdrop-blur-sm">
      <div className="flex h-full items-center gap-2 px-3 sm:px-4 lg:px-5">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onHome();
          }}
          className="mr-2 flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1"
          aria-label={`${BRAND_NAME} — home`}
        >
          <BrandMark className="size-8" />
          <span className="text-[15px] font-semibold tracking-tight text-fg">{BRAND_NAME}</span>
        </a>

        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          {MENUS.map((menu) => (
            <NavDropdown
              key={menu.id}
              menu={menu}
              open={openMenu === menu.id}
              savedCount={savedCount}
              onOpenChange={(o) => setOpenMenu(o ? menu.id : null)}
              onItem={handleItem}
            />
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onOpenSearch}
            className={cn(iconBtn, "xl:hidden")}
            aria-label="Search inspiration"
            aria-keyshortcuts="Meta+K Control+K"
          >
            <Search className="size-[18px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-keyshortcuts="Meta+K Control+K"
            className="mr-1 hidden h-9 w-52 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-subtle transition-colors hover:border-line-strong hover:text-muted xl:flex"
          >
            <Search className="size-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Search sites…</span>
            <kbd className="ml-auto rounded border border-line px-1.5 font-sans text-[11px] text-subtle">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePath("/submit")}
            className="hidden h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg md:inline-flex"
          >
            <Plus className="size-4" strokeWidth={2} />
            Submit
          </button>

          <a
            href="/pricing"
            onClick={(e) => {
              e.preventDefault();
              onNavigatePath("/pricing");
            }}
            className="hidden h-9 items-center rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg md:inline-flex"
          >
            Pricing
          </a>

          {(user?.role === "admin" || user?.role === "moderator") && (
            <button
              type="button"
              onClick={() => onNavigatePath("/admin")}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm font-medium text-fg transition-colors hover:border-line-strong hover:bg-surface-2 md:inline-flex"
            >
              <ShieldCheck className="size-4" strokeWidth={1.75} />
              {user.role === "admin" ? "Admin" : "Queue"}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenConnect}
            className="hidden h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-fg transition-colors hover:border-line-strong hover:bg-surface-2 sm:inline-flex"
          >
            <Plug className="size-4" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden lg:inline">Connect agent</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className={iconBtn}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun className="size-[18px]" strokeWidth={1.75} /> : <Moon className="size-[18px]" strokeWidth={1.75} />}
          </button>

          {user ? (
            <div ref={accountRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface pl-2 pr-2.5 text-sm font-medium text-fg transition-colors hover:border-line-strong hover:bg-surface-2"
              >
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="size-5 rounded-full bg-white object-cover" />
                ) : (
                  <span className="flex size-5 items-center justify-center rounded-full bg-fg text-[10px] font-bold uppercase text-canvas">
                    {user.name.slice(0, 1)}
                  </span>
                )}
                <span className="max-w-[90px] truncate">{user.name.split(" ")[0]}</span>
                {user.role !== "user" && (
                  <span className="rounded bg-surface-3 px-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                    {user.role}
                  </span>
                )}
              </button>
              {accountOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-60 animate-pop-in rounded-xl border border-line bg-surface p-1.5 shadow-2xl shadow-black/40">
                  <div className="border-b border-line px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-fg">{user.name}</p>
                      <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted">
                        {user.role}
                      </span>
                    </div>
                    <p className="truncate text-xs text-subtle">{user.email}</p>
                    <p className="mt-1 text-[10px] text-subtle">
                      {user.permissions?.length ?? 0} active permissions
                    </p>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onNavigatePath("/collections");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                    >
                      <FolderHeart className="size-4" />
                      Collections &amp; Saved
                      <span className="ml-auto text-xs tabular-nums text-subtle">{savedCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onNavigatePath("/submit");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                    >
                      <Plus className="size-4" />
                      Submit a website
                    </button>
                    {user.role === "user" && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          onNavigatePath("/pricing");
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                      >
                        <Sparkles className="size-4" />
                        Upgrade to Pro
                      </button>
                    )}
                    {(user.role === "sponsor" || user.role === "admin") && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          onNavigatePath("/sponsor");
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                      >
                        <Megaphone className="size-4" />
                        Sponsor console
                      </button>
                    )}
                    {(user.role === "admin" || user.role === "moderator") && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          onNavigatePath("/admin");
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                      >
                        <ShieldCheck className="size-4" />
                        {user.role === "admin" ? "Admin CMS" : "Moderation queue"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onNavigatePath("/sessions");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                    >
                      <Shield className="size-4" />
                      Sessions &amp; security
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onOpenConnect();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"
                    >
                      <Plug className="size-4" />
                      Agent API keys
                    </button>
                  </div>
                  <div className="border-t border-line pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-red-400 hover:bg-surface-2"
                    >
                      <LogOut className="size-4" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-fg px-3.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 sm:inline-flex"
            >
              <UserIcon className="size-3.5" />
              Sign in
            </button>
          )}

          <button type="button" onClick={onOpenMobileMenu} className={cn(iconBtn, "lg:hidden")} aria-label="Open menu">
            <Menu className="size-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </header>
  );
}

interface NavDropdownProps {
  menu: MenuDef;
  open: boolean;
  savedCount: number;
  onOpenChange: (open: boolean) => void;
  onItem: (item: MenuItem) => void;
}

function NavDropdown({ menu, open, savedCount, onOpenChange, onItem }: NavDropdownProps) {
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const focusFirst = useRef(false);

  useEffect(() => {
    if (!open) return;
    if (focusFirst.current) {
      focusFirst.current = false;
      panelRef.current?.querySelector<HTMLElement>("[data-menu-item]")?.focus();
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onOpenChange]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? []);
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        focusFirst.current = true;
        onOpenChange(true);
      } else items[(idx + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && open && idx >= 0) {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      items[(idx + step + items.length) % items.length]?.focus();
    }
  };

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (open && !wrapperRef.current?.contains(e.relatedTarget as Node | null)) onOpenChange(false);
  };

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        window.clearTimeout(closeTimer.current);
        onOpenChange(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        closeTimer.current = window.setTimeout(() => onOpenChange(false), 140);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onOpenChange(!open)}
        className={cn(
          "inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-surface-2 hover:text-fg",
          open ? "bg-surface-2 text-fg" : "text-muted",
        )}
      >
        {menu.label}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} strokeWidth={2} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} ref={panelRef} className="absolute left-0 top-full z-50 pt-2">
          <ul className="grid w-[540px] animate-pop-in grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-2 shadow-2xl shadow-black/30">
            {menu.items.map((item) => (
              <li key={item.title}>
                <button
                  type="button"
                  data-menu-item
                  onClick={() => onItem(item)}
                  className="flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-muted">
                    <item.icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-medium text-fg">
                      {item.title}
                      {item.action === "saved" && savedCount > 0 && (
                        <span className="rounded-full bg-surface-3 px-1.5 text-[11px] leading-5 tabular-nums text-muted">
                          {savedCount}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-subtle">{item.desc}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
