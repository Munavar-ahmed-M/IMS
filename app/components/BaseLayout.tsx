"use client";
import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "@/app/lib/redux/hooks";
import { setTheme } from "@/app/lib/redux/themeSlice";
import Sidebar from "@/app/components/Sidebar";
import Topbar from "@/app/components/TopBar";
export default function BaseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const isDark = useAppSelector((state) => state.theme.isDark);
  const dispatch = useAppDispatch();

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("ims-theme");
    if (savedTheme === "light") dispatch(setTheme(false));
    if (savedTheme === "dark") dispatch(setTheme(true));
  }, [dispatch]);

  useEffect(() => {
    window.localStorage.setItem("ims-theme", isDark ? "dark" : "light");
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  }, [isDark]);
  return (
    <>
      <div
        className={`apex-reference min-h-screen font-sans ${isDark ? "bg-[#0b0c10] text-zinc-100" : "theme-light bg-zinc-50 text-slate-900"}`}
      >
        <div className="flex  min-h-screen overflow-x-hidden">
          <Sidebar />
          <div className="min-w-0 flex-1 transition-all duration-300">
            <Topbar />
            {children}
          </div>
        </div>
      </div>
    </>
  );
}
