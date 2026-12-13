import { Image, Video } from "lucide-react";
import type { CSSProperties } from "react";
import type { CreationKind } from "@/types";

export function MockArtwork({ kind, seed = "studio", label = true }: { kind: CreationKind; seed?: string; label?: boolean }) {
  const score = [...seed].reduce((total, character) => total + character.charCodeAt(0), 0);
  const style = { "--seed-x": `${score % 30}%`, "--seed-r": `${(score % 70) - 20}deg` } as CSSProperties;
  return (
    <div className="artwork relative flex aspect-[4/3] items-center justify-center overflow-hidden" style={style}>
      <div className="relative z-[1] flex h-14 w-14 items-center justify-center rounded-full border border-foreground/25 bg-background/35 text-foreground backdrop-blur-md">
        {kind === "image" ? <Image size={22} /> : <Video size={22} />}
      </div>
      {label && <span className="absolute bottom-3 left-3 z-[1] rounded-full border border-foreground/15 bg-background/65 px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] text-foreground backdrop-blur-md">{kind === "video" ? "Mock preview" : "Placeholder"}</span>}
    </div>
  );
}
