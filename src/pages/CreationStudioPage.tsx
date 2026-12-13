import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, Image, Info, Loader2, Video } from "lucide-react";
import { submitGeneration, waitForJob } from "@/lib/functions";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/PageHeader";
import { MockArtwork } from "@/components/MockArtwork";
import { ASPECT_RATIOS, VIDEO_DURATIONS, validatePrompt, validateStudioSettings } from "@/lib/validation";
import type { CreationKind } from "@/types";

const styles = {
  image: ["Cinematic", "Editorial", "Product", "Surreal", "Minimal"],
  video: ["Cinematic motion", "Slow orbit", "Handheld", "Dream sequence", "Product motion"],
};

export function CreationStudioPage({ kind }: { kind: CreationKind }) {
  const isImage = kind === "image";
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState(styles[kind][0]);
  const [aspectRatio, setAspectRatio] = useState(profile?.preferred_aspect_ratio || "16:9");
  const [duration, setDuration] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [notice, setNotice] = useState("");
  // One request id per distinct submission, so a retry after a network error cannot create a duplicate job.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  useEffect(() => { setRequestId(crypto.randomUUID()); }, [prompt, style, aspectRatio, duration]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const promptError = validatePrompt(prompt);
    const settingsError = validateStudioSettings(kind, aspectRatio, duration);
    if (promptError || settingsError) { setError(promptError || settingsError || ""); return; }
    if (!user) return;
    setBusy(true); setError(""); setNotice(""); setComplete(false);
    const settings = { style, aspectRatio, ...(isImage ? {} : { duration }) };
    try {
      const { job } = await submitGeneration(kind, prompt.trim(), settings, requestId);
      setNotice("Your job is running on the server. You can leave this page; it will appear in My Creations.");
      const finished = await waitForJob(job.id);
      if (finished.status === "completed") setComplete(true);
      else if (finished.status === "failed") setError(finished.error_message || "The job failed. Please try again.");
      else setNotice("Still working. Check My Creations in a minute.");
      setRequestId(crypto.randomUUID());
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The job could not be created.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow={isImage ? "Image Studio" : "Video Studio"} title={isImage ? "Describe the unseen." : "Direct the next frame."} description={isImage ? "Turn a written direction into a private image concept. This phase creates a mock result, not AI imagery." : "Shape a short video concept with a prompt, motion style and duration. No video model is connected yet."} />
      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <form onSubmit={submit} className="panel p-6 sm:p-8">
          <div className="flex items-center gap-3 border-b border-border pb-6"><span className={`flex h-11 w-11 items-center justify-center rounded-xl ${isImage ? "bg-accent/10 text-accent" : "bg-gold/10 text-gold"}`}>{isImage ? <Image size={21} /> : <Video size={21} />}</span><div><h2 className="font-display text-lg font-bold">New {kind} concept</h2><p className="mt-1 text-xs text-muted-foreground">Private to your Studio account</p></div></div>
          <div className="mt-7"><div className="flex items-center justify-between"><label className="label" htmlFor="prompt">Creative prompt</label><span className="text-[0.65rem] text-muted-foreground">{prompt.length}/2,000</span></div><textarea id="prompt" className="field min-h-[170px] resize-y leading-7" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000} placeholder={isImage ? "A solitary glass observatory above a quiet ocean at blue hour, cinematic scale, soft volumetric light…" : "A slow camera orbit around a glass observatory above the ocean, clouds drifting gently, cinematic dawn light…"} required /></div>
          <div className={`mt-6 grid gap-5 ${isImage ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            <div><label className="label" htmlFor="style">Direction</label><select id="style" className="field" value={style} onChange={(e) => setStyle(e.target.value)}>{styles[kind].map((option) => <option key={option}>{option}</option>)}</select></div>
            <div><label className="label" htmlFor="aspect-ratio">Aspect ratio</label><select id="aspect-ratio" className="field" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>{ASPECT_RATIOS.map((ratio) => <option key={ratio}>{ratio}</option>)}</select></div>
            {!isImage && <div><label className="label" htmlFor="duration">Duration</label><select id="duration" className="field" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>{VIDEO_DURATIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select></div>}
          </div>
          <div className="mt-6 flex gap-3 rounded-xl border border-border bg-muted/60 p-4 text-xs leading-5 text-muted-foreground"><Info size={17} className="shrink-0 text-accent" /><p>Mock mode creates a job and a visual library placeholder so the workflow can be tested safely. It does not invoke an AI model or spend credits.</p></div>
          {notice && !complete && !error && <p role="status" className="mt-5 rounded-xl border border-border bg-muted/60 p-4 text-sm text-muted-foreground">{notice}</p>}
          {error && <p role="alert" className="mt-5 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
          {complete && <div role="status" className="mt-5 flex flex-col gap-3 rounded-xl border border-success/30 bg-success/10 p-4 text-sm text-success sm:flex-row sm:items-center sm:justify-between"><span className="flex items-center gap-2"><CheckCircle2 size={18} /> Mock creation added to your library.</span><button type="button" className="font-bold underline" onClick={() => navigate("/library")}>View creation</button></div>}
          <button className={`mt-7 w-full ${isImage ? "button-primary" : "button-secondary border-gold/40 text-gold"}`} disabled={busy}>{busy ? <><Loader2 size={17} className="animate-spin" /> Running mock job…</> : <>Create mock {kind} <ArrowRight size={17} /></>}</button>
        </form>
        <aside className="panel h-fit overflow-hidden xl:sticky xl:top-8"><MockArtwork kind={kind} seed={prompt || style} /><div className="p-6"><p className="eyebrow">What happens next</p><ol className="mt-5 space-y-5">{["Your prompt is saved as a private queued job.", "A secure background worker completes the job, even if you close this page.", "A labelled placeholder appears in My Creations."].map((step, index) => <li key={step} className="flex gap-3 text-sm leading-6 text-muted-foreground"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border font-display text-[0.65rem] text-accent">{index + 1}</span>{step}</li>)}</ol><Link to="/library" className="mt-7 flex items-center gap-2 text-sm font-semibold text-accent">Open My Creations <ArrowRight size={15} /></Link></div></aside>
      </div>
    </>
  );
}
