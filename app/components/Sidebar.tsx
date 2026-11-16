"use client";

import { Package, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navItems } from "./data";
import { useState } from "react";
import { useAppSelector } from "@/app/lib/redux/hooks";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useSession } from "next-auth/react";

export default function Sidebar() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const isDark = useAppSelector((state) => state.theme.isDark);
  const { data: session } = useSession();

  const onClose = () => setOpen(false);
  const onToggle = () => setCollapsed((prev) => !prev);

  // Theme-based styles
  const theme = isDark
    ? {
        sidebar: "bg-[#111319] text-zinc-300 border-zinc-800",
        header: "border-zinc-800",
        logo: "text-orange-400",
        title: "text-white",
        toggle: "hover:bg-zinc-800 text-zinc-300",
        active: " from-apex to-orange-400 text-white shadow-lg shadow-apex/20",
        inactive: "text-zinc-400 hover:bg-zinc-800 hover:text-white",
      }
    : {
        sidebar: "bg-white text-gray-700 border-gray-200",
        header: "border-gray-200",
        logo: "text-orange-500",
        title: "text-gray-900",
        toggle: "hover:bg-gray-100 text-gray-600",
        active:
          "bg-gradient-to-r from-apex to-orange-400 text-white shadow-lg shadow-orange-500/20",
        inactive: "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
      };
  const pathname = usePathname();
  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <button
          aria-label="Close navigation"
          onClick={onClose}
          className=" inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        data-app-sidebar
        className={` inset-y-0 left-0 z-50 flex flex-col
          border-r transition-all duration-300 ease-in-out
          ${theme.sidebar}
          ${collapsed ? "w-20" : "w-64"}
          ${open ? "translate-x-0" : "-translate-x-full"}
          lg:translate-x-0`}
      >
        {/* Header */}
        <div
          className={`flex h-16 shrink-0 items-center justify-between border-b px-4 ${theme.header}`}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <Package className={`h-6 w-6 shrink-0 ${theme.logo}`} />

            {!collapsed && (
              <span
                className={`whitespace-nowrap text-lg font-semibold ${theme.title}`}
              >
                My Dashboard
              </span>
            )}
          </div>

          {/* Desktop collapse toggle */}
          <button
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`hidden rounded-lg p-2 lg:block ${theme.toggle}`}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </button>

          {/* Mobile close button */}
          <button
            onClick={onClose}
            aria-label="Close sidebar"
            className={`rounded-lg p-2 lg:hidden ${theme.toggle}`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-2 overflow-y-auto p-3">
          {navItems.filter((item) => !session?.user?.role || item.roles.includes(session.user.role)).map((item) => {
            const isActive = pathname.startsWith(item.href);
            const Icon = item.icon;

            return (
              <Link href={item.href} key={item.name}>
                <button
                  key={item.name}
                  onClick={() => {
                    onClose();
                  }}
                  title={collapsed ? item.name : undefined}
                  aria-label={item.name}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl
                  px-3 py-3 text-sm font-medium transition-colors
                  ${collapsed ? "justify-center" : ""}
                  ${isActive ? theme.active : theme.inactive}`}
                >
                  <Icon className="h-5 w-5 shrink-0" />

                  {!collapsed && <span className="truncate">{item.name}</span>}
                </button>
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
