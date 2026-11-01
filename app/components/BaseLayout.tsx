"use client";
import { useAppSelector, useAppDispatch } from "@/app/lib/redux/hooks";
export default function BaseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const isDark = useAppSelector((state) => state.theme.isDark);
  return (
    <>
      <div
        className={`apex-reference min-h-screen font-sans ${isDark ? "bg-[#0b0c10] text-zinc-100" : "theme-light bg-zinc-50 text-slate-900"}`}
      >
        {children}
      </div>
    </>
  );
}
