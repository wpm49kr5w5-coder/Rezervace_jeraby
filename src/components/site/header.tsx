import Link from "next/link";
import { Brand } from "./brand";

export function SiteHeader({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-6">
        <Brand name={name} />
        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Hlavní navigace">
          <Link href="/#jeraby" className="hidden px-3 py-2 text-sm font-bold hover:text-brand md:block">
            Jeřáby
          </Link>
          <Link href="/rezervace" className="hidden px-3 py-2 text-sm font-bold hover:text-brand md:block">
            Kalendář
          </Link>
          <Link href="/#kontakt" className="hidden px-3 py-2 text-sm font-bold hover:text-brand md:block">
            Kontakt
          </Link>
          <Link
            href="/rezervace"
            className="ml-2 bg-brand px-4 py-3 text-xs font-bold tracking-wide text-white uppercase hover:bg-brand-dark sm:px-5 sm:text-sm"
          >
            Rezervovat jeřáb
          </Link>
        </nav>
      </div>
    </header>
  );
}
