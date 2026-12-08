/** Zobrazí se pouze tehdy, když chybí konfigurace Supabase (např. při prvním spuštění). */
export function ConfigNotice() {
  return (
    <div className="border-b-4 border-pending bg-pending-bg">
      <div className="mx-auto max-w-7xl px-4 py-4 text-sm sm:px-6">
        <strong>Aplikace není nakonfigurována.</strong> Nastavte proměnné prostředí{" "}
        <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> a{" "}
        <code>SUPABASE_SECRET_KEY</code> podle souboru <code>.env.example</code> a dokumentace v{" "}
        <code>docs/INSTALACE.md</code>.
      </div>
    </div>
  );
}
