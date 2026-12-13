import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Eye, EyeOff, Sparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { StudioLogo } from "@/components/StudioLogo";

type Mode = "login" | "register" | "forgot";

// The app may be served from a sub-path (e.g. a preview host), so build links from the base URL.
function appBaseUrl() { return new URL(import.meta.env.BASE_URL, window.location.origin).toString(); }

export function AuthPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (!loading && user) return <Navigate to="/dashboard" replace />;

  const switchMode = (next: Mode) => { setMode(next); setError(""); setMessage(""); };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(""); setMessage(""); setBusy(true);
    try {
      if (mode === "forgot") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: new URL("reset-password", appBaseUrl()).toString() });
        if (resetError) throw resetError;
        setMessage("If this account exists, a password reset link is on its way.");
        return;
      }
      if (mode === "register") {
        if (!displayName.trim()) throw new Error("Enter your display name.");
        if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
        const { data, error: signUpError } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: appBaseUrl(), data: { display_name: displayName.trim() } },
        });
        if (signUpError) {
          // The private-preview allowlist rejects uninvited emails inside the database.
          if (/database error saving new user/i.test(signUpError.message)) throw new Error("Studio is in a private preview. Registration is open to invited testers only.");
          throw signUpError;
        }
        if (!data.session) {
          setMessage("Your account is ready to confirm. Check your email, then use the confirmation link to sign in.");
          return;
        }
      } else {
        const { error: loginError } = await supabase.auth.signInWithPassword({ email, password });
        if (loginError) throw loginError;
      }
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== "/auth" ? from : "/dashboard", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden border-r border-border p-12 lg:flex lg:flex-col lg:justify-between xl:p-16">
        <StudioLogo />
        <div className="relative z-[1] max-w-[620px]">
          <p className="eyebrow">Your ideas, in a world of their own</p>
          <h1 className="mt-6 font-display text-[clamp(3rem,5.5vw,6rem)] font-bold leading-[0.98] tracking-[-0.055em]">Make room for<br /><span className="text-accent">the unreal.</span></h1>
          <p className="mt-7 max-w-lg text-base leading-8 text-muted-foreground">A private creative workspace for shaping image and video concepts, from the first prompt to your personal library.</p>
          <div className="mt-9 flex flex-wrap gap-5 text-xs text-muted-foreground">
            {['Private by design', 'Image + video', 'Your creative library'].map((item) => <span key={item} className="flex items-center gap-2"><Check size={14} className="text-accent" />{item}</span>)}
          </div>
        </div>
        <p className="relative z-[1] text-xs text-muted-foreground">Intelligent Technology. Limitless Possibilities.</p>
        <div className="studio-orbit absolute -right-32 top-[16%] h-[420px] w-[420px] opacity-30" />
        <Sparkles className="absolute right-[18%] top-[35%] text-gold" size={28} />
      </section>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[440px]">
          <div className="mb-12 lg:hidden"><StudioLogo /></div>
          <p className="eyebrow">Private creator access</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight">{mode === "login" ? "Welcome back." : mode === "register" ? "Create your space." : "Reset your password."}</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{mode === "login" ? "Sign in to continue to your Studio workspace." : mode === "register" ? "Start your private Studio account in a few details." : "We’ll send a secure reset link to your email."}</p>

          {mode !== "forgot" && <div className="mt-8 grid grid-cols-2 rounded-xl border border-border bg-card p-1"><button onClick={() => switchMode("login")} className={`rounded-lg py-2.5 text-sm font-semibold ${mode === "login" ? "bg-muted text-foreground" : "text-muted-foreground"}`}>Sign in</button><button onClick={() => switchMode("register")} className={`rounded-lg py-2.5 text-sm font-semibold ${mode === "register" ? "bg-muted text-foreground" : "text-muted-foreground"}`}>Register</button></div>}

          <form onSubmit={submit} className="mt-7 space-y-5">
            {mode === "register" && <div><label className="label" htmlFor="display-name">Display name</label><input id="display-name" className="field" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80} autoComplete="name" placeholder="How should Studio greet you?" required /></div>}
            <div><label className="label" htmlFor="email">Email address</label><input id="email" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required /></div>
            {mode !== "forgot" && <div><div className="flex items-center justify-between"><label className="label" htmlFor="password">Password</label>{mode === "login" && <button type="button" onClick={() => switchMode("forgot")} className="mb-2 text-xs text-accent">Forgot password?</button>}</div><div className="relative"><input id="password" type={showPassword ? "text" : "password"} className="field pr-12" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "register" ? "new-password" : "current-password"} placeholder={mode === "register" ? "At least 8 characters" : "Your password"} minLength={8} required /><button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-muted-foreground" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></div>}
            {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p>}
            {message && <p role="status" className="rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm leading-6 text-success">{message}</p>}
            <button className="button-primary w-full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in to Studio" : mode === "register" ? "Create account" : "Send reset link"}<ArrowRight size={17} /></button>
          </form>
          {mode === "forgot" && <button onClick={() => switchMode("login")} className="mt-6 text-sm text-muted-foreground hover:text-accent">← Back to sign in</button>}
          <p className="mt-10 text-center text-xs leading-5 text-muted-foreground">A product of <a href="https://gneiai.co.uk" className="text-foreground hover:text-accent">GNEI AI Labs</a>.<br />Private preview for invited testers.</p>
        </div>
      </main>
    </div>
  );
}
