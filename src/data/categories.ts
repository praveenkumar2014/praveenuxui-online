import {
  AppWindow,
  Blocks,
  BookOpen,
  Briefcase,
  Building,
  CodeXml,
  Cpu,
  Globe,
  GraduationCap,
  ImageIcon,
  Landmark,
  LayoutGrid,
  ListChecks,
  Megaphone,
  Monitor,
  Package,
  PanelsTopLeft,
  PenTool,
  Rows3,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Stamp,
} from "lucide-react";
import type { Category } from "@/types";

export const ALL_CATEGORY = "all";

export const CATEGORIES: Category[] = [
  {
    slug: "all",
    label: "All inspiration",
    short: "All",
    icon: LayoutGrid,
    heading: "Website Inspiration and Web Design Examples",
    blurb:
      "A hand-picked library of the best websites on the internet — updated weekly with landing pages, product sites, portfolios and more.",
  },
  {
    slug: "websites",
    label: "Websites",
    icon: Globe,
    heading: "Website Design Inspiration and Examples",
    blurb: "Complete marketing sites and landing pages with standout layout, type and motion.",
  },
  {
    slug: "sections",
    label: "Sections",
    icon: Rows3,
    heading: "Website Section Inspiration and Examples",
    blurb: "Heroes, pricing tables, feature grids and footers you can study block by block.",
  },
  {
    slug: "interface",
    label: "Interface",
    icon: PanelsTopLeft,
    heading: "Interface Design Inspiration and UI Examples",
    blurb: "Dashboards, editors and product UI with clear hierarchy and dense, calm layouts.",
  },
  {
    slug: "branding",
    label: "Branding",
    icon: Stamp,
    heading: "Branding Inspiration and Identity Examples",
    blurb: "Sites where the identity system — type, color and voice — carries the experience.",
  },
  {
    slug: "og-images",
    label: "OG Images",
    icon: ImageIcon,
    heading: "OG Image Inspiration and Social Card Examples",
    blurb: "Open Graph and social share cards that look sharp in every feed and chat preview.",
  },
  {
    slug: "agency",
    label: "Agency",
    icon: Building,
    heading: "Agency Website Inspiration and Examples",
    blurb: "Studios and agencies showing off their craft with bold type and confident case studies.",
  },
  {
    slug: "web-apps",
    label: "Web Apps",
    icon: AppWindow,
    heading: "Web App Design Inspiration and Examples",
    blurb: "Product sites for browser-based tools, from collaborative editors to analytics suites.",
  },
  {
    slug: "portfolio",
    label: "Portfolio",
    icon: Briefcase,
    heading: "Portfolio Website Inspiration and Examples",
    blurb: "Personal and studio portfolios that put the work first without losing personality.",
  },
  {
    slug: "ai",
    label: "Artificial Intelligence",
    short: "AI",
    icon: Sparkles,
    heading: "AI Website Inspiration and Design Examples",
    blurb: "Model labs, copilots and generative tools explaining complex products with clarity.",
  },
  {
    slug: "ecommerce",
    label: "E-commerce",
    icon: ShoppingBag,
    heading: "E-commerce Website Inspiration and Examples",
    blurb: "Storefronts with considered product photography, merchandising and checkout flows.",
  },
  {
    slug: "marketing",
    label: "Marketing",
    icon: Megaphone,
    heading: "Marketing Website Inspiration and Examples",
    blurb: "Conversion-focused pages for newsletters, campaigns and growth tooling.",
  },
  {
    slug: "assets",
    label: "Assets",
    icon: Package,
    heading: "Design Asset Website Inspiration and Examples",
    blurb: "Marketplaces and libraries for icons, fonts, mockups, illustrations and UI kits.",
  },
  {
    slug: "finance",
    label: "Finance",
    icon: Landmark,
    heading: "Finance and Fintech Website Inspiration",
    blurb: "Banks, cards and money tools that make trust and precision feel effortless.",
  },
  {
    slug: "development-tools",
    label: "Development Tools",
    short: "Dev Tools",
    icon: CodeXml,
    heading: "Developer Tool Website Inspiration and Examples",
    blurb: "Infrastructure, databases and frameworks with crisp docs-first marketing.",
  },
  {
    slug: "design-tools",
    label: "Design Tools",
    icon: PenTool,
    heading: "Design Tool Website Inspiration and Examples",
    blurb: "Canvas apps, prototyping and motion tools selling creativity to creatives.",
  },
  {
    slug: "productivity",
    label: "Productivity",
    icon: ListChecks,
    heading: "Productivity App Website Inspiration",
    blurb: "Calendars, notes, task managers and launchers that sell focus and speed.",
  },
  {
    slug: "mobile-apps",
    label: "Mobile Apps",
    icon: Smartphone,
    heading: "Mobile App Website Inspiration and Examples",
    blurb: "App landing pages with device mockups, App Store badges and tight storytelling.",
  },
  {
    slug: "tech",
    label: "Tech",
    icon: Cpu,
    heading: "Tech Website Inspiration and Design Examples",
    blurb: "Hardware and deep-tech companies presenting products with precision.",
  },
  {
    slug: "desktop-apps",
    label: "Desktop Apps",
    icon: Monitor,
    heading: "Desktop App Website Inspiration and Examples",
    blurb: "Native Mac and Windows apps with keyboard-first, craft-obsessed marketing sites.",
  },
  {
    slug: "web3",
    label: "Web3",
    icon: Blocks,
    heading: "Web3 and Crypto Website Inspiration",
    blurb: "Protocols, wallets and onchain apps that ditch the hype for clean product design.",
  },
  {
    slug: "education",
    label: "Education",
    icon: GraduationCap,
    heading: "Education Website Inspiration and Examples",
    blurb: "Learning platforms and courses that make getting started feel inviting.",
  },
  {
    slug: "catalog",
    label: "Catalog",
    icon: BookOpen,
    heading: "Catalog Website Inspiration and Examples",
    blurb: "Product catalogs and collections with editorial layouts and generous whitespace.",
  },
];

export const CATEGORY_MAP: Record<string, Category> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c]),
);

export function getCategory(slug: string): Category {
  return CATEGORY_MAP[slug] ?? CATEGORIES[0];
}

export function isValidCategory(slug: string | null | undefined): slug is string {
  return !!slug && slug in CATEGORY_MAP;
}
