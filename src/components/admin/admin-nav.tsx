"use client";

import { Building2, CalendarDays, ClipboardList, FileSpreadsheet, History, LayoutDashboard, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/rezervace", label: "Rezervace", icon: ClipboardList },
  { href: "/admin/kalendar", label: "Kalendář", icon: CalendarDays },
  { href: "/admin/firmy", label: "Firmy", icon: Building2 },
  { href: "/admin/vyuctovani", label: "Vyúčtování", icon: FileSpreadsheet },
  { href: "/admin/nastaveni", label: "Nastavení", icon: Settings },
  { href: "/admin/audit", label: "Audit", icon: History },
];

export function AdminNav({ badges }: { badges: Record<string, number> }) {
  const path = usePathname();
  return (
    <nav aria-label="Administrace" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {ITEMS.map((i) => {
        const active = i.exact ? path === i.href : path.startsWith(i.href);
        const badge = badges[i.href];
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "flex shrink-0 items-center gap-3 px-3 py-2.5 text-sm font-bold whitespace-nowrap lg:px-4 lg:py-3",
              active ? "bg-brand text-white" : "text-[#d6d6d6] hover:bg-white/10 hover:text-white",
            )}
          >
            <i.icon className="size-4" aria-hidden />
            {i.label}
            {badge ? (
              <span className={cn("ml-auto min-w-6 px-1.5 text-center text-xs", active ? "bg-white text-brand" : "bg-pending text-white")}>
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
