"use client";

import { useEffect, useState } from "react";
import { withSeconds } from "@/lib/auth-errors";

/** Whole seconds until `until` (ms since 1970), ticking down; 0 once it has passed. */
function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (now >= until) return;
    const t = setTimeout(() => setNow(Date.now()), 500);
    return () => clearTimeout(t);
  }, [now, until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** An error that says how long to wait, counting down, then says to go ahead. */
export function RetryCountdown({ message, until, className }: { message: string; until: number; className?: string }) {
  const left = useSecondsLeft(until);
  if (left === 0) {
    return (
      <p role="status" className={className} suppressHydrationWarning>
        Ready. You can try again now.
      </p>
    );
  }
  return (
    <p role="alert" aria-live="polite" className={className} suppressHydrationWarning>
      {withSeconds(message, left)}
    </p>
  );
}

/** A submit button that stays disabled until the wait is over. */
export function WaitButton({ until, className, children }: { until: number; className?: string; children: React.ReactNode }) {
  const left = useSecondsLeft(until);
  return (
    <button type="submit" disabled={left > 0} suppressHydrationWarning className={`${className ?? ""} disabled:cursor-not-allowed disabled:opacity-50`}>
      {left > 0 ? `Wait ${left}s` : children}
    </button>
  );
}
