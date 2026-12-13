import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Folder, Heart, Image, Plus, Trash2, Video, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/PageHeader";
import { MockArtwork } from "@/components/MockArtwork";
import type { Creation } from "@/types";

function CreationPreview({ creation }: { creation: Creation }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!creation.storage_path) return;
    let active = true;
    // Private file: a short-lived signed link, only issued to the owner.
    void supabase.storage.from("creations").createSignedUrl(creation.storage_path, 600).then(({ data }) => { if (active) setUrl(data?.signedUrl ?? null); });
    return () => { active = false; };
  }, [creation.storage_path]);
  if (!creation.storage_path) return <MockArtwork kind={creation.kind} seed={creation.result.seed || creation.id} />;
  if (!url) return <div className="artwork aspect-[4/3]" />;
  return creation.kind === "video"
    ? <video src={url} controls className="aspect-[4/3] w-full bg-black object-contain" />
    : <img src={url} alt={creation.title} className="aspect-[4/3] w-full object-cover" />;
}

type Filter = "all" | "image" | "video" | "favourites";

export function LibraryPage() {
  const { user } = useAuth();
  const [creations, setCreations] = useState<Creation[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Creation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error: loadError } = await supabase.from("creations").select("*").eq("user_id", user.id).order("created_at", { ascending: false });
    if (loadError) setError(loadError.message);
    setCreations((data as Creation[]) ?? []);
    setLoading(false);
  }, [user]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => creations.filter((item) => filter === "all" || (filter === "favourites" ? item.is_favorite : item.kind === filter)), [creations, filter]);

  const toggleFavourite = async (creation: Creation) => {
    const next = !creation.is_favorite;
    setCreations((items) => items.map((item) => item.id === creation.id ? { ...item, is_favorite: next } : item));
    const { error: updateError } = await supabase.from("creations").update({ is_favorite: next }).eq("id", creation.id);
    if (updateError) { setError(updateError.message); setCreations((items) => items.map((item) => item.id === creation.id ? creation : item)); }
  };

  const download = async (creation: Creation) => {
    if (!creation.storage_path) return;
    const { data, error: urlError } = await supabase.storage.from("creations").createSignedUrl(creation.storage_path, 300, { download: `${creation.title.replace(/[^a-z0-9]+/gi, "-").slice(0, 60) || "gnei-image"}.png` });
    if (urlError || !data) { setError(urlError?.message || "The download link could not be created."); return; }
    window.location.assign(data.signedUrl);
  };

  const remove = async (creation: Creation) => {
    if (!window.confirm(`Delete “${creation.title}” from your library?`)) return;
    if (creation.storage_path) {
      const { error: fileError } = await supabase.storage.from("creations").remove([creation.storage_path]);
      if (fileError) { setError(fileError.message); return; }
    }
    const { error: deleteError } = await supabase.from("creations").delete().eq("id", creation.id);
    if (deleteError) { setError(deleteError.message); return; }
    setCreations((items) => items.filter((item) => item.id !== creation.id)); setSelected(null);
  };

  return (
    <>
      <PageHeader eyebrow="My Creations" title="Every idea, kept close." description="Your private collection of generated images and mock video concepts. Only you and authorised Studio admins can see this library." action={<Link to="/image-studio" className="button-primary"><Plus size={16} /> New creation</Link>} />
      <div className="mb-6 flex flex-wrap gap-2">{(["all", "image", "video", "favourites"] as Filter[]).map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-full border px-4 py-2 text-xs font-semibold capitalize transition ${filter === item ? "border-accent bg-accent/10 text-accent" : "border-border text-muted-foreground hover:text-foreground"}`}>{item}</button>)}</div>
      {error && <p role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {loading ? <div className="panel p-12 text-center text-sm text-muted-foreground">Opening your private library…</div> : filtered.length ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((creation) => <article key={creation.id} className="panel group overflow-hidden"><button className="block w-full text-left" onClick={() => setSelected(creation)} aria-label={`View ${creation.title}`}><CreationPreview creation={creation} /></button><div className="p-5"><div className="flex items-start justify-between gap-3"><button onClick={() => setSelected(creation)} className="min-w-0 text-left"><h2 className="truncate font-display text-sm font-bold">{creation.title}</h2><p className="mt-2 flex items-center gap-2 text-[0.65rem] uppercase tracking-[0.12em] text-muted-foreground">{creation.kind === "image" ? <Image size={12} /> : <Video size={12} />}{creation.kind} · {new Date(creation.created_at).toLocaleDateString()}</p></button><button className={`shrink-0 p-2 ${creation.is_favorite ? "text-gold" : "text-muted-foreground hover:text-gold"}`} onClick={() => toggleFavourite(creation)} aria-label={creation.is_favorite ? `Remove ${creation.title} from favourites` : `Add ${creation.title} to favourites`}><Heart size={18} fill={creation.is_favorite ? "currentColor" : "none"} /></button></div></div></article>)}</div> : <div className="panel flex flex-col items-center px-6 py-16 text-center"><Folder className="text-muted-foreground" size={30} /><h2 className="mt-4 font-display text-xl font-bold">{creations.length ? "Nothing in this view yet." : "Your library starts here."}</h2><p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{creations.length ? "Try another filter or create a new concept." : "Create your first mock image or video concept. It will be private to your account."}</p><Link to="/image-studio" className="button-secondary mt-6">Create a concept</Link></div>}

      {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-5 backdrop-blur-md" role="dialog" aria-modal="true" aria-label={selected.title} onClick={() => setSelected(null)}><div className="panel max-h-[90vh] w-full max-w-2xl overflow-y-auto" onClick={(event) => event.stopPropagation()}><div className="flex items-center justify-between border-b border-border p-5"><p className="eyebrow">Creation detail</p><button className="icon-button" onClick={() => setSelected(null)} aria-label="Close creation detail"><X size={18} /></button></div><CreationPreview creation={selected} /><div className="p-6 sm:p-8"><h2 className="font-display text-2xl font-bold">{selected.title}</h2><p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{selected.prompt}</p><div className="mt-6 flex flex-wrap gap-2 text-xs text-muted-foreground">{Object.entries(selected.result).filter(([key]) => !["mock", "seed", "executionMs", "delayMs"].includes(key)).map(([key, value]) => <span key={key} className="rounded-full border border-border px-3 py-1.5">{key}: {String(value)}</span>)}</div><div className="mt-8 flex flex-wrap gap-3"><button className="button-secondary" onClick={() => toggleFavourite(selected)}><Heart size={16} />{selected.is_favorite ? "Unfavourite" : "Favourite"}</button>{selected.storage_path && <button className="button-secondary" onClick={() => download(selected)}><Download size={16} /> Download</button>}<button className="button-secondary !border-danger/30 !text-danger" onClick={() => remove(selected)}><Trash2 size={16} /> Delete</button></div></div></div></div>}
    </>
  );
}
