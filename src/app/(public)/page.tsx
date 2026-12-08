import { CalendarCheck, Clock, Mail, Phone, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ConfigNotice } from "@/components/site/config-notice";
import { getActiveCranes, getPublicAvailability, getPublicSettings } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/env";
import { daySlots, hourLabel } from "@/lib/time";

export default async function HomePage() {
  const [settings, cranes] = await Promise.all([getPublicSettings(), getActiveCranes()]);
  const now = { date: settings.today, hour: settings.current_hour };
  let todayItems: Awaited<ReturnType<typeof getPublicAvailability>> = [];
  try {
    if (isSupabaseConfigured()) todayItems = await getPublicAvailability(settings.today, settings.today);
  } catch {
    todayItems = [];
  }
  const hoursPerDay = settings.close_hour - settings.open_hour;

  return (
    <>
      {!isSupabaseConfigured() && <ConfigNotice />}

      {/* Úvod */}
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.3fr_1fr] lg:items-center">
          <div>
            <p className="mb-4 inline-block bg-brand px-3 py-1 text-xs font-bold tracking-[0.15em] text-white uppercase">
              Online rezervace jeřábů
            </p>
            <h1 className="text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Rezervujte jeřáb
              <br />
              rychle a přehledně.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-soft">
              Vyberte jeden ze {cranes.length || 4} jeřábů, zvolte datum a čas a odešlete žádost. Dostupnost vidíte
              v reálném čase, o schválení vás informujeme e-mailem.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/rezervace"
                className="bg-brand px-8 py-4 text-center text-base font-bold tracking-wide text-white uppercase hover:bg-brand-dark"
              >
                Rezervovat jeřáb
              </Link>
              <Link
                href="/rezervace"
                className="border-2 border-ink px-8 py-[14px] text-center text-base font-bold hover:bg-surface"
              >
                Zobrazit kalendář dostupnosti
              </Link>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-px bg-line">
            {[
              { k: "Jeřáby", v: String(cranes.length || 4) },
              { k: "Dní v týdnu", v: "7" },
              { k: "Provozní doba", v: `${hourLabel(settings.open_hour)}–${hourLabel(settings.close_hour)}` },
              { k: "Interval", v: "60 min" },
            ].map((x) => (
              <div key={x.k} className="bg-white p-6">
                <dt className="text-xs font-bold tracking-widest text-muted uppercase">{x.k}</dt>
                <dd className="mt-2 text-3xl font-bold">{x.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Jeřáby */}
      <section id="jeraby" className="bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <h2 className="text-3xl font-bold">Naše jeřáby</h2>
          <p className="mt-2 text-ink-soft">Každý jeřáb má vlastní nezávislý kalendář dostupnosti.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cranes.map((c) => {
              const slots = daySlots(todayItems, c.id, settings.today, settings.open_hour, settings.close_hour, now);
              const free = slots.filter((s) => s.kind === "free").length;
              return (
                <article key={c.id} className="flex flex-col border-t-4 border-brand bg-white p-6">
                  <h3 className="text-xl font-bold">{c.name}</h3>
                  {c.description && <p className="mt-2 text-sm text-ink-soft">{c.description}</p>}
                  <p className="mt-4 text-sm text-muted">Dnes volno</p>
                  <p className="text-2xl font-bold">
                    {free} <span className="text-base font-normal text-muted">z {hoursPerDay} h</span>
                  </p>
                  <div className="mt-3 flex h-2.5 gap-px" aria-hidden>
                    {slots.map((s) => (
                      <span
                        key={s.hour}
                        className="flex-1"
                        style={{
                          background:
                            s.kind === "free" ? "var(--free)" : s.kind === "pending" ? "var(--pending)" : s.kind === "approved" ? "var(--approved)" : s.kind === "blocked" ? "var(--blocked)" : "#dcdcdc",
                        }}
                      />
                    ))}
                  </div>
                  <Link
                    href={`/rezervace?jerab=${c.id}`}
                    className="mt-6 border-2 border-ink py-2.5 text-center text-sm font-bold hover:bg-ink hover:text-white"
                  >
                    Rezervovat {c.name}
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Jak to funguje */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <h2 className="text-3xl font-bold">Jak rezervace probíhá</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-4">
          {[
            { i: CalendarCheck, t: "Vyberte termín", d: "V kalendáři zvolte jeřáb, den a volné hodiny." },
            { i: Clock, t: "Vyplňte údaje", d: "Firma, kontaktní osoba, telefon a e-mail." },
            { i: ShieldCheck, t: "Schválení", d: "Termín je pro vás dočasně blokován, dokud žádost neschválíme." },
            { i: Mail, t: "Potvrzení e-mailem", d: "O schválení nebo zamítnutí vás informujeme e-mailem." },
          ].map((s, idx) => (
            <li key={s.t} className="border-l-4 border-ink pl-4">
              <span className="text-sm font-bold text-brand">0{idx + 1}</span>
              <s.i className="mt-2 size-7" aria-hidden />
              <h3 className="mt-3 text-lg font-bold">{s.t}</h3>
              <p className="mt-1 text-sm text-ink-soft">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Provozní doba a kontakt */}
      <section id="kontakt" className="bg-ink text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold">Provozní doba</h2>
            <p className="mt-4 text-lg">
              Pondělí – neděle, celoročně
              <br />
              <strong className="text-4xl">
                {hourLabel(settings.open_hour)} – {hourLabel(settings.close_hour)}
              </strong>
            </p>
            <p className="mt-3 text-[#cfcfcf]">
              Rezervace po celých hodinách ({hoursPerDay} hodinových slotů denně). Lze rezervovat jednu i více po sobě
              jdoucích hodin.
            </p>
          </div>
          <div>
            <h2 className="text-3xl font-bold">Kontakt</h2>
            <p className="mt-4 text-xl font-bold">{settings.company_name}</p>
            <ul className="mt-4 space-y-3 text-lg">
              {settings.contact_phone && (
                <li className="flex items-center gap-3">
                  <Phone className="size-5 text-brand" aria-hidden />
                  <a href={`tel:${settings.contact_phone.replace(/\s/g, "")}`} className="hover:underline">
                    {settings.contact_phone}
                  </a>
                </li>
              )}
              {settings.contact_email && (
                <li className="flex items-center gap-3">
                  <Mail className="size-5 text-brand" aria-hidden />
                  <a href={`mailto:${settings.contact_email}`} className="hover:underline">
                    {settings.contact_email}
                  </a>
                </li>
              )}
              {settings.address && <li className="whitespace-pre-line text-[#cfcfcf]">{settings.address}</li>}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
