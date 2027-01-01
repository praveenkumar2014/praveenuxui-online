import { BrandMark, BRAND_NAME } from "@/components/BrandMark";

interface SiteFooterProps {
  savedCount: number;
  promoDismissed: boolean;
  onRestorePromo: () => void;
  onClearSaved: () => void;
  onNavigatePath: (path: string) => void;
}

export function SiteFooter({ savedCount, promoDismissed, onRestorePromo, onClearSaved, onNavigatePath }: SiteFooterProps) {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-8 text-sm text-subtle sm:px-6 md:flex-row md:items-center md:justify-between lg:px-10">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-6" />
          <span>{BRAND_NAME} — curated web design inspiration directory.</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" onClick={() => onNavigatePath("/submit")} className="rounded transition-colors hover:text-fg">
            Submit site
          </button>
          <button type="button" onClick={() => onNavigatePath("/pricing")} className="rounded transition-colors hover:text-fg">
            Pricing &amp; Sponsors
          </button>
          <button type="button" onClick={() => onNavigatePath("/collections")} className="rounded transition-colors hover:text-fg">
            Collections
          </button>
          <button type="button" onClick={() => onNavigatePath("/admin")} className="rounded transition-colors hover:text-fg">
            Admin
          </button>
          {promoDismissed && (
            <button type="button" onClick={onRestorePromo} className="rounded transition-colors hover:text-fg">
              Show sponsor banner
            </button>
          )}
          <button
            type="button"
            onClick={onClearSaved}
            disabled={savedCount === 0}
            className="rounded transition-colors hover:text-fg disabled:pointer-events-none disabled:opacity-50"
          >
            Clear saved ({savedCount})
          </button>
          <span className="hidden items-center gap-1.5 sm:inline-flex">
            Press
            <kbd className="rounded border border-line px-1.5 font-sans text-[11px]">⌘K</kbd>
            to search
          </span>
        </div>
      </div>
    </footer>
  );
}
