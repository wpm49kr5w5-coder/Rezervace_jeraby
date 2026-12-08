import Link from "next/link";
import type { PublicSettings } from "@/lib/types";
import { hourLabel } from "@/lib/time";

export function SiteFooter({ settings }: { settings: PublicSettings }) {
  return (
    <footer className="mt-auto bg-ink text-[#d0d0d0]">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
        <div>
          <p className="text-lg font-bold text-white">{settings.company_name}</p>
          <p className="mt-2 text-sm">Online rezervace jeřábů</p>
        </div>
        <div className="text-sm leading-7">
          <p className="font-bold text-white">Provozní doba</p>
          <p>
            Pondělí – neděle, {hourLabel(settings.open_hour)}–{hourLabel(settings.close_hour)}
          </p>
          <p>Celoročně, rezervace po celých hodinách</p>
        </div>
        <div className="text-sm leading-7">
          <p className="font-bold text-white">Kontakt</p>
          {settings.contact_phone && (
            <p>
              <a href={`tel:${settings.contact_phone.replace(/\s/g, "")}`} className="hover:text-white">
                {settings.contact_phone}
              </a>
            </p>
          )}
          {settings.contact_email && (
            <p>
              <a href={`mailto:${settings.contact_email}`} className="hover:text-white">
                {settings.contact_email}
              </a>
            </p>
          )}
          {settings.address && <p className="whitespace-pre-line">{settings.address}</p>}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs sm:px-6">
          <span>© {new Date().getFullYear()} {settings.company_name}</span>
          <Link href="/admin" className="hover:text-white">
            Administrace
          </Link>
        </div>
      </div>
    </footer>
  );
}
