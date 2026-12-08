import { STATUS_LABELS, type ReservationStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

const STATUS_CLASS: Record<ReservationStatus, string> = {
  pending: "bg-pending-bg text-[#8a4b00] border-pending",
  approved: "bg-approved-bg text-[#8f0005] border-approved",
  rejected: "bg-[#ececec] text-ink-soft border-[#9a9a9a]",
  cancelled: "bg-[#ececec] text-ink-soft border-[#9a9a9a]",
};

export function StatusBadge({ status, className }: { status: ReservationStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center border-l-4 px-2 py-0.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap",
        STATUS_CLASS[status],
        className,
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("inline-flex items-center bg-surface px-2 py-0.5 text-xs font-bold uppercase tracking-wide", className)}
      {...props}
    />
  );
}
