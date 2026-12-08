import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export interface AdminSession {
  userId: string;
  email: string;
  role: "admin" | "owner";
}

/**
 * Ověří na serveru, že požadavek pochází od přihlášeného administrátora.
 * getUser() ověřuje token proti Supabase Auth (nelze podvrhnout cookie).
 */
export async function getAdmin(): Promise<AdminSession | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: admin } = await supabase
    .from("admin_users")
    .select("id, email, role")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!admin) return null;
  return { userId: admin.id, email: admin.email, role: admin.role };
}

export async function requireAdmin(): Promise<AdminSession> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
