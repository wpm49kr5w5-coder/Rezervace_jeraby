"use client";

import { Building2, Check, Loader2, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface CompanyValue {
  company_id: string | null;
  company_name: string;
  /** true = zákazník navrhuje novou firmu */
  isNew: boolean;
}

interface Props {
  value: CompanyValue;
  onChange: (v: CompanyValue) => void;
  error?: string;
  endpoint?: string;
  newLabel?: string;
  inputId?: string;
}

/** Našeptávač existujících firem s možností navrhnout novou firmu. */
export function CompanyPicker({ value, onChange, error, endpoint = "/api/companies", newLabel, inputId }: Props) {
  const [query, setQuery] = useState(value.company_name);
  const [found, setItems] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  const chosen = value.company_id || value.isNew;

  useEffect(() => {
    if (chosen) return;
    const q = query.trim();
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`${endpoint}?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((b) => setItems(b.items ?? []))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, chosen, endpoint]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const q = query.trim();
  const items = q.length >= 2 ? found : [];
  const exact = items.find((i) => i.name.trim().toLowerCase() === q.toLowerCase());
  const options: ({ kind: "existing"; id: string; name: string } | { kind: "new"; name: string })[] = [
    ...items.map((i) => ({ kind: "existing" as const, ...i })),
    ...(q.length >= 2 && !exact ? [{ kind: "new" as const, name: q }] : []),
  ];

  const pick = (o: (typeof options)[number]) => {
    if (o.kind === "existing") onChange({ company_id: o.id, company_name: o.name, isNew: false });
    else onChange({ company_id: null, company_name: o.name, isNew: true });
    setQuery(o.name);
    setOpen(false);
  };

  if (chosen) {
    return (
      <div
        className={cn(
          "flex min-h-11 items-center justify-between gap-3 border px-3 py-2",
          value.isNew ? "border-pending bg-pending-bg" : "border-free bg-free-bg",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {value.isNew ? <Plus className="size-4 shrink-0" /> : <Check className="size-4 shrink-0 text-free" />}
          <div className="min-w-0">
            <p className="truncate font-bold">{value.company_name}</p>
            {value.isNew && (
              <p className="text-xs text-[#7a4300]">{newLabel ?? "Nová firma – bude ověřena administrátorem."}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          className="p-1 text-muted hover:text-ink"
          aria-label="Změnit firmu"
          onClick={() => {
            onChange({ company_id: null, company_name: "", isNew: false });
            setQuery("");
          }}
        >
          <X className="size-5" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative" ref={boxRef}>
      <div className="relative">
        <Building2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input
          id={inputId}
          value={query}
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={!!error}
          autoComplete="organization"
          placeholder="Začněte psát název firmy…"
          className="pl-9"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (!options.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, options.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && open) {
              e.preventDefault();
              pick(options[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
        />
        {loading && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted" />}
      </div>
      {open && options.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto border border-ink bg-white shadow-lg">
          {options.map((o, i) => (
            <li
              key={o.kind === "existing" ? o.id : "__new"}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2 px-3 py-3 text-[15px]",
                i === active && "bg-surface",
                o.kind === "new" && "border-t border-line font-bold text-brand",
              )}
            >
              {o.kind === "new" ? (
                <>
                  <Plus className="size-4" /> Navrhnout novou firmu „{o.name}“
                </>
              ) : (
                <>
                  <Building2 className="size-4 text-muted" /> {o.name}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
