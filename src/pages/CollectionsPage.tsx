import { useState, type FormEvent } from "react";
import { ArrowLeft, Bookmark, FolderHeart, Plus, Trash2, X } from "lucide-react";
import { Thumbnail } from "@/components/Thumbnail";
import { getFallbackImage, inspirations as localSeeds } from "@/data/inspirations";
import { api, ApiError } from "@/lib/api";
import type { Collection, Inspiration, User } from "@/types";

interface CollectionsPageProps {
  user: User | null;
  allSites: Inspiration[];
  savedIds: string[];
  collections: Collection[];
  onBack: () => void;
  onOpenSite: (slug: string) => void;
  onRequireAuth: () => void;
  onUpdateState: (payload: { savedIds: string[]; collections: Collection[] }) => void;
  onNotify: (msg: string) => void;
}

export function CollectionsPage({
  user,
  allSites,
  savedIds,
  collections,
  onBack,
  onOpenSite,
  onRequireAuth,
  onUpdateState,
  onNotify,
}: CollectionsPageProps) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [creating, setCreating] = useState(false);

  const siteById = new Map<string, Inspiration>();
  for (const s of allSites) siteById.set(s.id, s);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await api.createCollection({ name: name.trim(), description: desc.trim() });
      onUpdateState({ savedIds: res.savedIds, collections: res.collections });
      setName("");
      setDesc("");
      onNotify("Moodboard created");
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : "Could not create collection");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await api.deleteCollection(id);
      onUpdateState({ savedIds: res.savedIds, collections: res.collections });
      onNotify("Moodboard deleted");
    } catch {
      onNotify("Failed to delete moodboard");
    }
  };

  const handleRemoveItem = async (colId: string, siteId: string) => {
    try {
      const res = await api.removeFromCollection(colId, siteId);
      onUpdateState({ savedIds: res.savedIds, collections: res.collections });
      onNotify("Removed from moodboard");
    } catch {
      onNotify("Failed to update moodboard");
    }
  };

  const savedItems = savedIds.map((id) => siteById.get(id)).filter((s): s is Inspiration => !!s);

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-20 pt-8 sm:px-6 lg:px-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
      >
        <ArrowLeft className="size-4" />
        Back to gallery
      </button>

      <header className="mt-6">
        <h1 className="text-3xl font-semibold tracking-tight text-fg">Saved &amp; Moodboards</h1>
        <p className="mt-2 text-sm text-muted">
          {user
            ? `Synced to ${user.email}. Organize your bookmarked websites into custom moodboards.`
            : "You are viewing local browser bookmarks. Sign in to sync across devices and create custom moodboards."}
        </p>
      </header>

      {!user ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6">
          <FolderHeart className="size-6 text-muted" />
          <p className="mt-3 text-base font-medium text-fg">Sync your {savedIds.length} saved sites to the cloud</p>
          <p className="mt-1 text-sm text-muted">
            Sign in or create an account and your localStorage bookmarks will be automatically migrated into your database account.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
          >
            Sign in to sync
          </button>
        </div>
      ) : (
        <form onSubmit={handleCreate} className="mt-8 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 sm:flex-row">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New moodboard name (e.g. Fintech Pricing)"
            className="h-10 flex-1 rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle"
          />
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Short note (optional)"
            className="h-10 flex-1 rounded-lg border border-line bg-canvas px-3 text-sm text-fg placeholder:text-subtle"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
          >
            <Plus className="size-4" />
            Create board
          </button>
        </form>
      )}

      {/* Custom collections */}
      {user && collections.length > 0 && (
        <div className="mt-10 space-y-8">
          {collections.map((col) => {
            const colSites = col.siteIds.map((id) => siteById.get(id)).filter((s): s is Inspiration => !!s);
            return (
              <section key={col.id} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-fg">{col.name}</h2>
                    {col.description && <p className="mt-0.5 text-sm text-muted">{col.description}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(col.id)}
                    aria-label={`Delete ${col.name}`}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-red-400"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                {colSites.length === 0 ? (
                  <p className="mt-4 text-xs text-subtle">Empty board — open any site detail page and click “Add to moodboard”.</p>
                ) : (
                  <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {colSites.map((s) => {
                      const fallback = localSeeds.find((i) => i.id === s.id);
                      return (
                        <li key={s.id} className="group relative">
                          <button type="button" onClick={() => onOpenSite(s.slug || s.id)} className="block w-full text-left">
                            <div className="overflow-hidden rounded-xl border border-line bg-canvas">
                              <Thumbnail
                                src={s.imageUrl || fallback?.imageUrl || ""}
                                title={s.title}
                                fallback={() => (fallback ? getFallbackImage(fallback) : undefined)}
                                className="aspect-[16/10]"
                              />
                            </div>
                            <span className="mt-2 block truncate text-sm font-medium text-fg">{s.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(col.id, s.id)}
                            aria-label={`Remove ${s.title}`}
                            className="absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-lg border border-line bg-canvas text-subtle opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
                          >
                            <X className="size-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* All saved bookmarks */}
      <section className="mt-12">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-fg">
          <Bookmark className="size-4" />
          All saved bookmarks ({savedItems.length})
        </h2>
        {savedItems.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No sites saved yet. Browse the gallery and hit the bookmark icon on any card.</p>
        ) : (
          <ul className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {savedItems.map((s) => {
              const fallback = localSeeds.find((i) => i.id === s.id);
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpenSite(s.slug || s.id)} className="group block w-full text-left">
                    <div className="overflow-hidden rounded-xl border border-line bg-surface">
                      <Thumbnail
                        src={s.imageUrl || fallback?.imageUrl || ""}
                        title={s.title}
                        fallback={() => (fallback ? getFallbackImage(fallback) : undefined)}
                        className="aspect-[16/10] transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                    <span className="mt-2 block truncate text-sm font-medium text-fg">{s.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
