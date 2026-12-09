import { PageHeader } from "@/components/admin/page-header";
import { CraneRow, SettingsForm } from "@/components/admin/settings-form";
import { WhatsAppTest } from "@/components/admin/whatsapp-test";
import { WhatsAppBulkButton } from "@/components/admin/whatsapp-send";
import { upcomingApproved } from "@/lib/notify/whatsapp";
import { pragueNow } from "@/lib/time";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { serverEnv } from "@/lib/server-env";
import { createClient } from "@/lib/supabase/server";
import type { AppSettings, Crane } from "@/lib/types";

export const metadata = { title: "Nastavení" };
export const maxDuration = 300;

export default async function SettingsPage() {
  const supabase = await createClient();
  const [{ data: s }, { data: cranes }, { data: admins }] = await Promise.all([
    supabase.from("app_settings").select("*").eq("id", true).single(),
    supabase.from("cranes").select("*").order("sort_order"),
    supabase.from("admin_users").select("email, role, created_at").order("created_at"),
  ]);
  const waConfigured = !!(serverEnv.callmebotPhone && serverEnv.callmebotApiKey);
  const upcomingCount = waConfigured ? (await upcomingApproved(pragueNow().date)).length : 0;
  return (
    <>
      <PageHeader title="Nastavení" description="Základní údaje provozovatele, provozní doba a jeřáby." />
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Provozovatel a provoz</CardTitle>
          </CardHeader>
          <CardContent>{s && <SettingsForm initial={s as AppSettings} />}</CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Jeřáby</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-line py-0">
              {((cranes ?? []) as Crane[]).map((c) => (
                <CraneRow key={c.id} crane={c} />
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>WhatsApp upozornění</CardTitle>
            </CardHeader>
            <CardContent>
              <WhatsAppTest configured={waConfigured} />
              {waConfigured && <WhatsAppBulkButton count={upcomingCount} />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Administrátoři</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm">
                {admins?.map((a) => (
                  <li key={a.email}>
                    <strong>{a.email}</strong> <span className="text-muted">({a.role})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted">
                Nové administrátory přidáte skriptem <code>npm run admin:create</code> nebo SQL příkazem – viz
                docs/ADMINISTRATOR.md.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
