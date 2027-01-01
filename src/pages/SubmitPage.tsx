import { useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Globe, Loader2, Send } from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/utils/cn";

interface SubmitPageProps {
  onBack: () => void;
  onNotify: (msg: string) => void;
}

export function SubmitPage({ onBack, onNotify }: SubmitPageProps) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [selectedCats, setSelectedCats] = useState<string[]>(["websites"]);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleCat = (slug: string) => {
    setSelectedCats((prev) =>
      prev.includes(slug) ? (prev.length > 1 ? prev.filter((x) => x !== slug) : prev) : [...prev, slug].slice(0, 5),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createSite({
        title,
        url,
        description,
        categories: selectedCats,
        thumbnailUrl: thumbnailUrl.trim() || undefined,
      });
      setDone(true);
      onNotify(res.message || "Submitted for admin review!");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit website.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <CheckCircle2 className="mx-auto size-12 text-emerald-400" />
        <h1 className="mt-4 text-2xl font-semibold text-fg">Submission received</h1>
        <p className="mt-2 text-sm text-muted">
          Your website is now in the Admin moderation queue as <code className="text-fg">pending</code>. Once reviewed and approved, it will appear live in the gallery.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              setDone(false);
              setTitle("");
              setUrl("");
              setDescription("");
              setThumbnailUrl("");
            }}
            className="h-10 rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-surface-2"
          >
            Submit another
          </button>
          <button
            type="button"
            onClick={onBack}
            className="h-10 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
          >
            Back to gallery
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
      >
        <ArrowLeft className="size-4" />
        Back to gallery
      </button>

      <header className="mt-6">
        <h1 className="text-3xl font-semibold tracking-tight text-fg">Submit a website</h1>
        <p className="mt-2 text-sm text-muted">
          Share a standout product site, agency portfolio, or AI interface. Every submission enters the moderation queue for review before publishing.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5 rounded-2xl border border-line bg-surface p-6">
        <div>
          <label htmlFor="sub-title" className="mb-1.5 block text-xs font-medium text-muted">
            Site title *
          </label>
          <input
            id="sub-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Stripe Press"
            className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
          />
        </div>

        <div>
          <label htmlFor="sub-url" className="mb-1.5 block text-xs font-medium text-muted">
            Live URL *
          </label>
          <div className="relative">
            <Globe className="pointer-events-none absolute left-3 top-3 size-4 text-subtle" />
            <input
              id="sub-url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="h-10 w-full rounded-lg border border-line bg-canvas pl-9 pr-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
            />
          </div>
        </div>

        <div>
          <label htmlFor="sub-desc" className="mb-1.5 block text-xs font-medium text-muted">
            Why is it inspiring?
          </label>
          <textarea
            id="sub-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the layout, typography, motion, or interaction details..."
            className="w-full rounded-lg border border-line bg-canvas p-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
          />
        </div>

        <div>
          <label htmlFor="sub-thumb" className="mb-1.5 block text-xs font-medium text-muted">
            Preview image URL (optional — headless capture runs after approval)
          </label>
          <input
            id="sub-thumb"
            value={thumbnailUrl}
            onChange={(e) => setThumbnailUrl(e.target.value)}
            placeholder="https://.../screenshot.webp"
            className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle focus:border-line-strong"
          />
        </div>

        <div>
          <span className="mb-2 block text-xs font-medium text-muted">Categories (pick up to 5)</span>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.filter((c) => c.slug !== "all").map((c) => {
              const active = selectedCats.includes(c.slug);
              return (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => toggleCat(c.slug)}
                  className={cn(
                    "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors",
                    active
                      ? "border-fg bg-fg text-canvas"
                      : "border-line bg-canvas text-muted hover:border-line-strong hover:text-fg",
                  )}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-fg text-sm font-medium text-canvas hover:opacity-90 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          Submit for review
        </button>
      </form>
    </div>
  );
}
