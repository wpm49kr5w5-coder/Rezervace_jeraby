import type { Metadata } from "next";
import { BookingClient } from "@/components/booking/booking-client";
import { ConfigNotice } from "@/components/site/config-notice";
import { getActiveCranes, getPublicSettings } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/env";
import { createFormToken } from "@/lib/request";
import { hourLabel } from "@/lib/time";

export const metadata: Metadata = { title: "Rezervace jeřábu" };

export default async function ReservationPage({ searchParams }: PageProps<"/rezervace">) {
  const sp = await searchParams;
  const [settings, cranes] = await Promise.all([getPublicSettings(), getActiveCranes()]);
  const initialCrane = Number(Array.isArray(sp.jerab) ? sp.jerab[0] : sp.jerab) || undefined;

  return (
    <>
      {!isSupabaseConfigured() && <ConfigNotice />}
      <div className="mx-auto max-w-7xl px-4 pt-8 pb-28 sm:px-6 xl:pb-12">
        <header className="mb-6">
          <h1 className="text-3xl font-bold sm:text-4xl">Rezervace jeřábu</h1>
          <p className="mt-2 text-ink-soft">
            Provoz denně {hourLabel(settings.open_hour)}–{hourLabel(settings.close_hour)}. Vyberte jeřáb a volné hodiny
            v kalendáři, poté vyplňte formulář.
          </p>
        </header>
        <BookingClient
          cranes={cranes}
          openHour={settings.open_hour}
          closeHour={settings.close_hour}
          maxDaysAhead={settings.max_days_ahead}
          formToken={createFormToken()}
          initialCraneId={cranes.some((c) => c.id === initialCrane) ? initialCrane : undefined}
        />
      </div>
    </>
  );
}
