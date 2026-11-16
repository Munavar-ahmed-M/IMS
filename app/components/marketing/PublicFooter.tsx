import Link from "next/link";
import { Boxes, Code2 as Github } from "lucide-react";

export default function PublicFooter() {
  return <footer className="border-t border-white/8 bg-[#08090d]">
    <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.5fr_1fr_1fr]">
      <div><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-500 text-white"><Boxes className="h-4 w-4" /></span><span className="font-[Space_Grotesk] font-bold text-white">Apex Inventory</span></div><p className="mt-4 max-w-sm text-sm leading-6 text-zinc-500">A focused operating system for Indian retailers—inventory, GST sales, purchasing, payments and insight in one secure workspace.</p></div>
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-zinc-600">Product</p><div className="mt-4 grid gap-3 text-sm text-zinc-400"><Link href="/about" className="hover:text-white">About the application</Link><Link href="/blog" className="hover:text-white">Product journal</Link><Link href="/login" className="hover:text-white">Sign in</Link></div></div>
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-zinc-600">Build</p><div className="mt-4 grid gap-3 text-sm text-zinc-400"><Link href="/developer" className="hover:text-white">Developer</Link><a href="https://github.com/Munavar-ahmed-M/IMS" target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-white"><Github className="h-4 w-4" />GitHub repository</a></div></div>
    </div>
    <div className="mx-auto flex max-w-7xl flex-col gap-2 border-t border-white/8 px-5 py-5 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between sm:px-8"><p>© 2026 Apex Inventory. Built for dependable retail operations.</p><p>Secure by design · GST ready · Cloud deployed</p></div>
  </footer>;
}
