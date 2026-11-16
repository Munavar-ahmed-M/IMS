import { NextResponse } from "next/server";
import { auth } from "@/auth";

const publicPages = new Set(["/", "/about", "/blog", "/developer", "/login", "/signup", "/verify-email", "/forgot-password", "/reset-password"]);
const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const pageRoles: Array<[string, string[]]> = [
  ["/dashboard", ["owner", "manager"]],
  ["/analytics", ["owner", "manager"]],
  ["/finance", ["owner", "manager"]],
  ["/purchase-orders", ["owner", "manager", "stock_keeper"]],
  ["/products", ["owner", "manager", "stock_keeper"]],
  ["/pos", ["owner", "manager", "cashier"]],
  ["/sales", ["owner", "manager", "cashier"]],
  ["/parties", ["owner", "manager", "cashier"]],
  ["/settings", ["owner"]],
];

export default auth((request) => {
  const { pathname, origin } = request.nextUrl;

  if (pathname.startsWith("/api/") && !safeMethods.has(request.method)) {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 1_000_000) return NextResponse.json({ error: "Request body is too large" }, { status: 413 });
    const fetchSite = request.headers.get("sec-fetch-site");
    const requestOrigin = request.headers.get("origin");
    if (fetchSite === "cross-site" || (requestOrigin && requestOrigin !== origin)) {
      return NextResponse.json({ error: "Cross-site request blocked" }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) return NextResponse.next();
  if (publicPages.has(pathname)) {
    if (request.auth && (pathname === "/login" || pathname === "/signup")) return NextResponse.redirect(new URL("/dashboard", request.url));
    return NextResponse.next();
  }
  if (!request.auth) {
    const login = new URL("/login", request.url);
    login.searchParams.set("callbackUrl", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  const rule = pageRoles.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const role = request.auth.user?.role;
  if (rule && (!role || !rule[1].includes(role))) {
    return NextResponse.redirect(new URL(role === "cashier" ? "/pos" : role === "stock_keeper" ? "/products" : "/dashboard", request.url));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
