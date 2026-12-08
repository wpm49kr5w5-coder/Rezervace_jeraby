import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Značka v záhlaví. Červený obdélník s názvem provozovatele dle manuálu
 * (červená #d60008, bílé písmo). Oficiální logo lze nahrát do /public/logo.svg
 * a zapnout proměnnou NEXT_PUBLIC_LOGO_URL=/logo.svg.
 */
export function Brand({ name, className, href = "/" }: { name: string; className?: string; href?: string }) {
  const logo = process.env.NEXT_PUBLIC_LOGO_URL;
  return (
    <Link href={href} className={cn("flex items-center gap-3", className)} aria-label={`${name} – úvod`}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt={name} className="h-9 w-auto sm:h-10" />
      ) : (
        <span className="bg-brand px-3 py-1.5 text-[17px] leading-none font-bold tracking-tight text-white sm:px-4 sm:py-2 sm:text-xl">
          {name}
        </span>
      )}
      <span className="hidden text-[11px] leading-tight font-bold tracking-[0.12em] text-ink uppercase md:block">
        Online rezervace
        <br />
        jeřábů
      </span>
    </Link>
  );
}
