import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { ExternalLink, Folder, Image, LayoutDashboard, LogOut, Menu, Settings, Shield, Video, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { StudioLogo } from "./StudioLogo";

const navigation = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/image-studio", label: "Image Studio", icon: Image },
  { to: "/video-studio", label: "Video Studio", icon: Video },
  { to: "/library", label: "My Creations", icon: Folder },
  { to: "/account", label: "Account", icon: Settings },
];

export function DashboardLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { profile, user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const name = profile?.display_name || user?.email?.split("@")[0] || "Creator";

  const logout = async () => {
    await signOut();
    navigate("/auth");
  };

  const links = (
    <>
      {navigation.map((item) => (
        <NavLink key={item.to} to={item.to} onClick={() => setMenuOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${isActive ? "bg-accent/10 text-accent" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
          <item.icon size={18} /> {item.label}
        </NavLink>
      ))}
      {isAdmin && (
        <NavLink to="/admin" onClick={() => setMenuOpen(false)} className={({ isActive }) => `mt-3 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition ${isActive ? "border-gold/40 bg-gold/10 text-gold" : "border-border text-muted-foreground hover:text-gold"}`}>
          <Shield size={18} /> Admin
        </NavLink>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-card/80 px-4 py-6 backdrop-blur-xl lg:flex">
        <div className="px-3"><StudioLogo /></div>
        <nav className="mt-10 flex flex-1 flex-col gap-1.5" aria-label="Studio navigation">{links}</nav>
        <div className="rounded-2xl border border-border bg-background/60 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/15 font-display text-sm font-bold text-accent">{name.charAt(0).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{name}</p><p className="truncate text-[0.65rem] text-muted-foreground">{user?.email}</p></div>
          </div>
          <button onClick={logout} className="mt-4 flex w-full items-center gap-2 text-xs font-medium text-muted-foreground transition hover:text-danger"><LogOut size={15} /> Sign out</button>
        </div>
      </aside>

      <header className="sticky top-0 z-40 flex h-[72px] items-center justify-between border-b border-border bg-background/90 px-5 backdrop-blur-xl lg:hidden">
        <StudioLogo />
        <button className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
      </header>
      {menuOpen && (
        <div className="fixed inset-0 z-30 bg-background/70 pt-[72px] backdrop-blur-sm lg:hidden" onClick={() => setMenuOpen(false)}>
          <nav className="flex h-full flex-col gap-2 border-r border-border bg-card p-5" aria-label="Mobile Studio navigation" onClick={(event) => event.stopPropagation()}>
            {links}
            <button onClick={logout} className="mt-auto flex items-center gap-3 rounded-xl px-4 py-3 text-left text-sm text-muted-foreground"><LogOut size={18} /> Sign out</button>
          </nav>
        </div>
      )}

      <main className="min-h-screen lg:pl-[248px]">
        <div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 sm:py-10 lg:px-10">
          <div className="mb-8 hidden items-center justify-between border-b border-border pb-5 lg:flex">
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="status-dot" /> Studio workspace online</p>
            <a href="https://gneiai.co.uk" target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs text-muted-foreground transition hover:text-accent">GNEI AI Labs <ExternalLink size={13} /></a>
          </div>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
