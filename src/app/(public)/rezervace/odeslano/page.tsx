import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Žádost odeslána", robots: { index: false } };

export default async function SentPage({ searchParams }: PageProps<"/rezervace/odeslano">) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.c) ? sp.c[0] : sp.c;
  const number = raw && /^R\d{4}-\d{6}$/.test(raw) ? raw : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="border-t-4 border-pending bg-surface p-6 sm:p-10">
        <CheckCircle2 className="size-12 text-free" aria-hidden />
        <h1 className="mt-4 text-3xl font-bold">Žádost o rezervaci byla přijata</h1>
        {number && (
          <p className="mt-4 text-lg">
            Číslo žádosti: <strong className="font-mono">{number}</strong>
          </p>
        )}
        <div className="mt-6 border-l-4 border-pending bg-pending-bg px-4 py-3">
          <p className="font-bold">Rezervace zatím není potvrzená.</p>
          <p className="mt-1 text-sm">
            Vaše žádost čeká na schválení provozovatelem. Termín je pro vás po tuto dobu dočasně blokován. O výsledku vás
            budeme informovat e-mailem.
          </p>
        </div>
        <p className="mt-6 text-sm text-ink-soft">
          Na zadaný e-mail jsme odeslali potvrzení o přijetí žádosti. Pokud nedorazí, zkontrolujte složku nevyžádané
          pošty.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/rezervace" className="bg-brand px-6 py-3 text-center font-bold text-white hover:bg-brand-dark">
            Nová rezervace
          </Link>
          <Link href="/" className="border-2 border-ink px-6 py-[10px] text-center font-bold hover:bg-surface">
            Zpět na úvod
          </Link>
        </div>
      </div>
    </div>
  );
}
