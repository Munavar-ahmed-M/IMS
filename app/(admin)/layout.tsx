import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import BaseLayout from "@/app/components/BaseLayout";
import { verifyToken } from "@/app/lib/auth";
import StoreProvider from "../components/StoreProvider";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // const cookieStore = await cookies();

  // const token = cookieStore.get("token")?.value;

  // // No JWT: redirect to login
  // if (!token) {
  //   redirect("/login");
  // }

  // // Verify JWT on the server
  // try {
  //   const user = await verifyToken(token);

  //   if (!user) {
  //     redirect("/login");
  //   }
  // } catch {
  //   redirect("/login");
  // }

  return (
    <StoreProvider>
      <BaseLayout>
        <menu className="p-6">{children}</menu>
      </BaseLayout>
    </StoreProvider>
  );
}
