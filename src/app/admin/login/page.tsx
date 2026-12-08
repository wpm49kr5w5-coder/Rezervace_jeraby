import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Přihlášení do administrace", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  if (isSupabaseConfigured() && (await getAdmin())) redirect("/admin");
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/admin";
  return (
    <main className="grid min-h-dvh place-items-center bg-surface px-4 py-10">
      <div className="w-full max-w-md border-t-4 border-brand bg-white p-6 shadow-sm sm:p-8">
        <span className="inline-block bg-brand px-3 py-1.5 text-lg font-bold text-white">Administrace</span>
        <h1 className="mt-5 text-2xl font-bold">Přihlášení</h1>
        <p className="mt-1 text-sm text-muted">Online rezervace jeřábů – přístup pouze pro administrátory.</p>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
