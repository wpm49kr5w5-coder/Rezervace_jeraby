import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { getPublicSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: LayoutProps<"/">) {
  const settings = await getPublicSettings();
  return (
    <>
      <SiteHeader name={settings.company_name} />
      {settings.public_notice && (
        <div className="bg-pending-bg">
          <p className="mx-auto max-w-7xl px-4 py-2.5 text-sm font-medium whitespace-pre-line text-[#5c3200] sm:px-6">
            {settings.public_notice}
          </p>
        </div>
      )}
      <main className="flex-1">{children}</main>
      <SiteFooter settings={settings} />
    </>
  );
}
