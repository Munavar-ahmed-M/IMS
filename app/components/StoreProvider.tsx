"use client";

import { useState } from "react";
import { Provider } from "react-redux";
import { makeStore, AppStore } from "@/app/lib/redux/store";
import type { ReactNode } from "react";
import { SessionProvider } from "next-auth/react";

export default function StoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState<AppStore>(makeStore);

  return <SessionProvider refetchOnWindowFocus><Provider store={store}>{children}</Provider></SessionProvider>;
}
