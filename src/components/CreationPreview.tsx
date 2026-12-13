import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { MockArtwork } from "@/components/MockArtwork";
import type { Creation } from "@/types";

export function CreationPreview({ creation }: { creation: Creation }) {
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
