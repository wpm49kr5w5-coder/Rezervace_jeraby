import { LogOut } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: { default: "Administrace", template: "%s | Administrace" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requireAdmin();
  const supabase = await createClient();
  const [pending, requests] = await Promise.all([
    supabase.from("reservations").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("company_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:flex-row">
      <aside className="bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-5 lg:py-6">
          <Link href="/admin" className="inline-block bg-brand px-3 py-1.5 text-base font-bold">
            Rezervace jeřábů
          </Link>
          <p className="hidden text-xs tracking-widest text-[#9a9a9a] uppercase lg:mt-2 lg:block">Administrace</p>
          <form action={logoutAction} className="lg:hidden">
            <button className="flex items-center gap-2 p-2 text-sm text-[#d6d6d6]" aria-label="Odhlásit">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
        <div className="px-2 pb-2 lg:flex-1 lg:px-3">
          <AdminNav badges={{ "/admin/rezervace": pending.count ?? 0, "/admin/firmy": requests.count ?? 0 }} />
        </div>
        <div className="hidden border-t border-white/10 p-4 text-sm lg:block">
          <p className="truncate text-[#bdbdbd]" title={admin.email}>
            {admin.email}
          </p>
          <div className="mt-3 flex items-center justify-between">
            <Link href="/" className="text-[#d6d6d6] hover:text-white" target="_blank">
              Veřejný web ↗
            </Link>
            <form action={logoutAction}>
              <button className="flex items-center gap-2 font-bold text-[#d6d6d6] hover:text-white">
                <LogOut className="size-4" /> Odhlásit
              </button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
