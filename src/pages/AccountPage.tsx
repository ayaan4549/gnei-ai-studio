import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Trash2, UserRound } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { deleteAccount } from "@/lib/functions";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/PageHeader";
import { ASPECT_RATIOS } from "@/lib/validation";

export function AccountPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [emailUpdates, setEmailUpdates] = useState(true);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteMessage, setDeleteMessage] = useState("");

  useEffect(() => {
    if (profile) { setDisplayName(profile.display_name); setAspectRatio(profile.preferred_aspect_ratio); setEmailUpdates(profile.email_updates); }
  }, [profile]);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault(); setProfileMessage(""); setProfileError("");
    if (!displayName.trim()) { setProfileError("Enter a display name."); return; }
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ display_name: displayName.trim(), preferred_aspect_ratio: aspectRatio, email_updates: emailUpdates }).eq("id", user!.id);
    if (error) setProfileError(error.message); else { setProfileMessage("Your account settings have been saved."); await refreshProfile(); }
    setBusy(false);
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault(); setPasswordMessage("");
    if (newPassword.length < 8) { setPasswordMessage("Use at least 8 characters for the new password."); return; }
    if (newPassword !== confirmPassword) { setPasswordMessage("The new passwords do not match."); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword, current_password: currentPassword });
    if (error) setPasswordMessage(error.message); else { setPasswordMessage("Your password has been updated."); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); }
    setBusy(false);
  };

  const removeAccount = async (event: FormEvent) => {
    event.preventDefault(); setDeleteMessage("");
    if (deleteConfirm !== "DELETE MY ACCOUNT") { setDeleteMessage("Type DELETE MY ACCOUNT exactly to confirm."); return; }
    setBusy(true);
    try {
      await deleteAccount(deleteConfirm);
      await signOut();
    } catch (deleteError) {
      setDeleteMessage(deleteError instanceof Error ? deleteError.message : "Your account could not be deleted.");
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Account & settings" title="Make Studio yours." description="Manage your creator profile, workspace preferences and account security." />
      <div className="grid gap-6 xl:grid-cols-2">
        <form onSubmit={saveProfile} className="panel p-6 sm:p-8"><div className="flex items-center gap-3"><UserRound className="text-accent" size={22} /><h2 className="font-display text-lg font-bold">Creator profile</h2></div><div className="mt-7 space-y-5"><div><label className="label" htmlFor="account-name">Display name</label><input id="account-name" className="field" maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} required /></div><div><label className="label" htmlFor="account-email">Email address</label><input id="account-email" className="field opacity-60" value={user?.email || ""} readOnly aria-describedby="email-note" /><p id="email-note" className="mt-2 text-xs text-muted-foreground">Your sign-in email cannot be changed in this phase.</p></div><div><label className="label" htmlFor="preferred-ratio">Default aspect ratio</label><select id="preferred-ratio" className="field" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>{ASPECT_RATIOS.map((ratio) => <option key={ratio}>{ratio}</option>)}</select></div><label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4"><input type="checkbox" className="mt-1 h-4 w-4 accent-[hsl(var(--accent))]" checked={emailUpdates} onChange={(e) => setEmailUpdates(e.target.checked)} /><span><span className="block text-sm font-semibold">Studio product updates</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">Receive occasional news about Studio features and private previews.</span></span></label></div>{profileError && <p role="alert" className="mt-5 text-sm text-danger">{profileError}</p>}{profileMessage && <p role="status" className="mt-5 flex items-center gap-2 text-sm text-success"><CheckCircle2 size={16} />{profileMessage}</p>}<button className="button-primary mt-7" disabled={busy}>Save profile</button></form>

        <div className="space-y-6"><form onSubmit={changePassword} className="panel p-6 sm:p-8"><div className="flex items-center gap-3"><KeyRound className="text-gold" size={22} /><h2 className="font-display text-lg font-bold">Password & security</h2></div><div className="mt-7 space-y-5"><div><label className="label" htmlFor="current-password">Current password</label><input id="current-password" className="field" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></div><div><label className="label" htmlFor="account-new-password">New password</label><input id="account-new-password" className="field" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></div><div><label className="label" htmlFor="account-confirm-password">Confirm new password</label><input id="account-confirm-password" className="field" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></div></div>{passwordMessage && <p role="status" className={`mt-5 text-sm ${passwordMessage.includes("updated") ? "text-success" : "text-danger"}`}>{passwordMessage}</p>}<button className="button-secondary mt-7" disabled={busy}>Update password</button></form><section className="panel p-6 sm:p-8"><p className="eyebrow">Session</p><h2 className="mt-3 font-display text-lg font-bold">Done creating for now?</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Sign out on this device. Your private creations will be waiting when you return.</p><button onClick={() => signOut()} className="button-secondary mt-6">Sign out</button></section><form onSubmit={removeAccount} className="panel border-danger/30 p-6 sm:p-8"><div className="flex items-center gap-3"><Trash2 className="text-danger" size={22} /><h2 className="font-display text-lg font-bold">Delete account</h2></div><p className="mt-3 text-sm leading-6 text-muted-foreground">Permanently deletes your account, profile, prompts and every stored image and video. This cannot be undone.</p><label className="label mt-5" htmlFor="delete-confirm">Type DELETE MY ACCOUNT to confirm</label><input id="delete-confirm" className="field" autoComplete="off" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />{deleteMessage && <p role="alert" className="mt-4 text-sm text-danger">{deleteMessage}</p>}<button className="button-secondary mt-6 !border-danger/30 !text-danger" disabled={busy || deleteConfirm !== "DELETE MY ACCOUNT"}>Delete my account</button></form></div>
      </div>
    </>
  );
}
