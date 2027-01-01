import brandLogo from "@/assets/brand-logo.png";
import { cn } from "@/utils/cn";

/** Brand mark for praveenuxui.online using the monochrome portrait emblem. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src={brandLogo}
      alt="praveenuxui.online logo"
      className={cn(
        "shrink-0 rounded-full bg-white object-cover ring-1 ring-line-strong",
        className,
      )}
    />
  );
}

export const BRAND_NAME = "praveenuxui.online";
