import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { StudioLogo } from "@/components/StudioLogo";

export function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [validRecovery, setValidRecovery] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    setValidRecovery(window.location.hash.includes("type=recovery"));
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") setValidRecovery(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setMessage("");
    if (password.length < 8) { setMessage("Use at least 8 characters."); return; }
    if (password !== confirmation) { setMessage("The passwords do not match."); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    navigate("/dashboard", { replace: true });
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md"><StudioLogo /><div className="panel mt-10 p-7 sm:p-9"><p className="eyebrow">Account recovery</p><h1 className="mt-3 font-display text-3xl font-bold">Choose a new password.</h1>{validRecovery ? <form onSubmit={submit} className="mt-7 space-y-5"><div><label className="label" htmlFor="new-password">New password</label><input id="new-password" className="field" type="password" minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div><div><label className="label" htmlFor="confirm-password">Confirm password</label><input id="confirm-password" className="field" type="password" minLength={8} autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required /></div>{message && <p role="alert" className="text-sm text-danger">{message}</p>}<button className="button-primary w-full" disabled={busy}>{busy ? "Updating…" : "Update password"}</button></form> : <div className="mt-6"><p className="text-sm leading-6 text-muted-foreground">This recovery link is invalid or has expired. Request a new link to continue.</p><Link to="/auth" className="button-primary mt-6">Request a new link</Link></div>}</div></div>
    </main>
  );
}
