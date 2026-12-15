import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/adminAuth";
import { ChangePasswordClient } from "./ChangePasswordClient";

export const dynamic = "force-dynamic";

export default async function AdminChangePasswordPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (!session.mustChangePassword) redirect("/admin");
  return <ChangePasswordClient minimumLength={session.email === "nilce@pousada.local" ? 8 : 14} />;
}
