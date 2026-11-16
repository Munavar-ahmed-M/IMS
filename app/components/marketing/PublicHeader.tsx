"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, Menu, X } from "lucide-react";
import { useState } from "react";

const links = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/blog", label: "Blog" },
  { href: "/developer", label: "Developer" },
];

export default function PublicHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return <header className="sticky top-0 z-50 border-b border-white/8 bg-[#08090d]/85 backdrop-blur-xl">
    <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-5 sm:px-8">
      <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-500 text-white shadow-lg shadow-orange-500/20"><Boxes className="h-5 w-5" /></span>
        <span><span className="block font-[Space_Grotesk] text-[15px] font-bold tracking-tight text-white">Apex Inventory</span><span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Retail operations</span></span>
      </Link>
      <nav className="hidden items-center gap-1 md:flex">
        {links.map((link) => <Link key={link.href} href={link.href} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${pathname === link.href ? "bg-white/8 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-white"}`}>{link.label}</Link>)}
      </nav>
      <div className="hidden items-center gap-2 md:flex"><Link href="/login" className="rounded-lg px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:text-white">Sign in</Link><Link href="/signup" className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-orange-400">Start free</Link></div>
      <button onClick={() => setOpen((value) => !value)} className="rounded-lg border border-white/10 p-2 text-zinc-300 md:hidden" aria-label="Toggle navigation">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
    </div>
    {open && <div className="border-t border-white/8 px-5 py-4 md:hidden"><nav className="mx-auto grid max-w-7xl gap-1">{links.map((link) => <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className={`rounded-lg px-3 py-2.5 text-sm font-medium ${pathname === link.href ? "bg-white/8 text-white" : "text-zinc-400"}`}>{link.label}</Link>)}<div className="mt-2 grid grid-cols-2 gap-2"><Link href="/login" className="rounded-lg border border-white/10 px-4 py-2.5 text-center text-sm font-semibold text-white">Sign in</Link><Link href="/signup" className="rounded-lg bg-orange-500 px-4 py-2.5 text-center text-sm font-bold text-white">Start free</Link></div></nav></div>}
  </header>;
}
