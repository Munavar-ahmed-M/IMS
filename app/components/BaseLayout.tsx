"use client";
import { useAppSelector, useAppDispatch } from "@/app/lib/redux/hooks";
import Sidebar from "@/app/components/Sidebar";
import Topbar from "@/app/components/TopBar";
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
        <div className="flex  min-h-screen overflow-x-hidden">
          <Sidebar />
          <div className={` flex-1 transition-all duration-300 ]`}>
            <Topbar />
            {children}
          </div>
        </div>
      </div>
    </>
  );
}
