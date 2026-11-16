"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Bell, ChevronDown, Menu, Moon, Sun } from "lucide-react";
import { useAppSelector, useAppDispatch } from "@/app/lib/redux/hooks";
import { toggleTheme } from "@/app/lib/redux/themeSlice";
import { signOut } from "next-auth/react";

interface SessionUser {
  name?: string;
  email?: string;
  role?: string;
  businessName?: string;
}

export default function Topbar() {
  const router = useRouter();
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userData, setUserData] = useState<SessionUser | null>(null);

  const onMenu = () => {};
  const isDark = useAppSelector((state) => state.theme.isDark);
  const dispatch = useAppDispatch();

  // Fetch real logged-in user and shop session info
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.user) setUserData(data.user);
      })
      .catch(() => {});
  }, []);

  async function handleSignOut() {
    await signOut({ redirect: false });
    router.replace("/login");
    router.refresh();
  }

  // Generate initials for avatar fallback (e.g., "Rahul Sharma" -> "RS")
  const userInitials = userData?.name
    ? userData.name
        .split(" ")
        .map((n: string) => n[0])
        .join("")
        .substring(0, 2)
        .toUpperCase()
    : "JD";

  return (
    <header data-app-topbar className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-zinc-800/80 bg-[#0b0c10]/80 px-4 backdrop-blur-xl sm:px-8">
      <div className="flex items-center gap-4">
        <button
          onClick={onMenu}
          aria-label="Open Menu"
          className="rounded-xl p-2 text-zinc-300 transition hover:bg-zinc-800 lg:hidden"
        >
          <Menu className="h-6 w-6" />
        </button>
        <span className="text-sm font-bold text-orange-500 tracking-wide hidden sm:inline-block">
          {userData?.businessName || "Apex Inventory"}
        </span>
      </div>

      <div className="flex items-center gap-2 sm:gap-4">
        <div className="relative">
          <button
            aria-label="Notifications"
            onClick={() => {
              setNotificationsOpen(!notificationsOpen);
              setProfileOpen(false);
            }}
            className="relative rounded-xl border border-zinc-800 bg-[#12141c] p-2.5 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800"
          >
            <Bell className="h-5 w-5" />
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-apex ring-2 ring-[#0b0c10]" />
          </button>
          {notificationsOpen && (
            <div className="absolute right-0 mt-3 w-80 rounded-2xl border border-zinc-800 bg-[#12141c] p-3 shadow-2xl">
              <h3 className="border-b border-zinc-800 pb-3 text-sm font-bold text-white">
                System Alerts{" "}
                <span className="float-right rounded-full bg-apex/20 px-2 py-0.5 text-[11px] text-apex">
                  4 New
                </span>
              </h3>
              <div className="space-y-3 pt-3 text-xs">
                <div>
                  <p className="font-bold text-apex">Low Stock Warning</p>
                  <p className="text-zinc-400">
                    Check items reaching reorder thresholds.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-emerald-400">
                    System Operational
                  </p>
                  <p className="text-zinc-400">
                    Tenant database synced successfully.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="relative">
          <button
            onClick={() => {
              setProfileOpen(!profileOpen);
              setNotificationsOpen(false);
            }}
            className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-[#12141c] p-1.5 transition hover:border-zinc-700"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-apex to-orange-400 text-xs font-extrabold text-white">
              {userInitials}
            </div>
            <div className="hidden pr-1 text-left md:block">
              <p className="text-xs font-bold text-white">
                {userData?.name || "John Doe"}
              </p>
              <p className="mt-1 text-[10px] font-semibold text-apex uppercase">
                {userData?.role || "Lead Inventory Spec."}
              </p>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-zinc-400 md:block" />
          </button>
          {profileOpen && (
            <div className="absolute right-0 mt-3 w-64 rounded-2xl border border-zinc-800 bg-[#12141c] py-2 text-white shadow-2xl">
              <div className="border-b border-zinc-800 px-4 py-3">
                <p className="text-sm font-bold">
                  {userData?.name || "John Doe"}
                </p>
                <p className="truncate text-xs text-zinc-400">
                  {userData?.email || "j.doe@apexlogistics.com"}
                </p>
              </div>
              <button
                onClick={() => dispatch(toggleTheme())}
                className="flex w-full items-center justify-between border-b border-zinc-800 px-4 py-3 text-xs font-bold hover:bg-apex/10"
              >
                <span className="flex items-center gap-2">
                  {isDark ? (
                    <Moon className="h-4 w-4 text-apex" />
                  ) : (
                    <Sun className="h-4 w-4 text-apex" />
                  )}
                  {isDark ? "Dark Mode" : "Light Mode"}
                </span>
                <span
                  className={`h-5 w-10 rounded-full p-0.5 transition ${isDark ? "bg-apex" : "bg-zinc-600"}`}
                >
                  <span
                    className={`block h-4 w-4 rounded-full bg-white transition transform ${isDark ? "translate-x-5" : "translate-x-0"}`}
                  />
                </span>
              </button>
              <button
                onClick={() => router.push("/settings")}
                className="w-full px-4 py-3 text-left text-xs hover:bg-apex/10 transition"
              >
                Account Settings
              </button>
              <button
                onClick={handleSignOut}
                className="w-full px-4 py-3 text-left text-xs text-rose-400 hover:bg-rose-500/10 transition"
              >
                Sign Out System
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
