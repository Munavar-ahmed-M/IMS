import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    role: string;
    businessId: string;
    sessionVersion: number;
  }

  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: string;
      businessId: string;
      sessionVersion: number;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: string;
    businessId?: string;
    sessionVersion?: number;
  }
}
