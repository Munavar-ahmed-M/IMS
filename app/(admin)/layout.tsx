import { Suspense } from "react";
import BaseLayout from "@/app/components/BaseLayout";
import StoreProvider from "../components/StoreProvider";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0c10]" />}>
      <StoreProvider>
        <BaseLayout>
          <main className="p-4 sm:p-6">{children}</main>
        </BaseLayout>
      </StoreProvider>
    </Suspense>
  );
}
