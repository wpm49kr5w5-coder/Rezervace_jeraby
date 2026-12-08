import * as React from "react";
import { cn } from "@/lib/utils";

export const fieldBase =
  "w-full border border-[#c9c9c9] bg-white px-3 text-[16px] text-ink placeholder:text-[#9a9a9a] focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/15 disabled:bg-surface disabled:text-muted aria-[invalid=true]:border-brand";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldBase, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldBase, "min-h-24 py-2.5", className)} {...props} />;
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(fieldBase, "h-11 pr-8", className)} {...props} />;
}
