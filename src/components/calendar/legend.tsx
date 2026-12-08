import { SLOT_COLORS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const ITEMS = [
  { kind: "free", label: "Volný termín" },
  { kind: "pending", label: "Čeká na schválení" },
  { kind: "approved", label: "Schválená rezervace" },
  { kind: "blocked", label: "Blokovaný termín" },
] as const;

export function Legend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-5 gap-y-2 text-sm", className)} aria-label="Legenda barev">
      {ITEMS.map((i) => (
        <li key={i.kind} className="flex items-center gap-2">
          <span className="inline-block size-4" style={{ background: SLOT_COLORS[i.kind].border }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
