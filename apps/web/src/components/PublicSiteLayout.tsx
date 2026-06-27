import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { cx } from "../lib/format";

const links = [
  { to: "/features", label: "Features" },
  { to: "/pricing", label: "Pricing" },
  { to: "/help", label: "Help Center" },
  { to: "/contact", label: "Contact" }
];

export function PublicSiteLayout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-white text-slate-950">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-3 font-semibold" aria-label="IBMS home">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-950 text-sm text-white">IB</span>
            <span>IBMS</span>
          </Link>
          <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
            {links.map((item) => <NavLink key={item.to} to={item.to} className={({ isActive }) => cx("text-sm font-medium hover:text-blue-700", isActive ? "text-blue-700" : "text-slate-600")}>{item.label}</NavLink>)}
          </nav>
          <div className="hidden items-center gap-3 md:flex">
            <Link className="btn-secondary" to="/login">Sign in</Link>
            <Link className="btn-primary" to="/login?mode=register">Start free trial</Link>
          </div>
          <button className="icon-button md:hidden" aria-label={open ? "Close navigation" : "Open navigation"} onClick={() => setOpen((value) => !value)}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
        {open ? (
          <nav className="border-t border-slate-200 bg-white p-4 md:hidden" aria-label="Mobile navigation">
            <div className="space-y-1">
              {links.map((item) => <Link key={item.to} to={item.to} onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">{item.label}</Link>)}
              <Link to="/login" onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Sign in</Link>
              <Link to="/login?mode=register" onClick={() => setOpen(false)} className="mt-3 btn-primary w-full">Start free trial</Link>
            </div>
          </nav>
        ) : null}
      </header>
      <Outlet />
      <footer className="border-t border-slate-200 bg-slate-950 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto_auto] lg:px-8">
          <div>
            <p className="font-semibold text-white">IBMS</p>
            <p className="mt-2 max-w-md text-sm leading-6">A secure operations workspace for growing businesses.</p>
          </div>
          <div className="grid gap-2 text-sm">
            <Link to="/help" className="hover:text-white">Help Center</Link>
            <Link to="/contact" className="hover:text-white">Contact</Link>
          </div>
          <div className="grid gap-2 text-sm">
            <Link to="/legal/terms" className="hover:text-white">Terms</Link>
            <Link to="/legal/privacy" className="hover:text-white">Privacy</Link>
            <Link to="/legal/dpa" className="hover:text-white">Data Processing Agreement</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
