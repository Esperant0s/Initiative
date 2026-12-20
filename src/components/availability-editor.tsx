"use client";

import { useEffect, useRef, useState } from "react";
import { SLOTS_PER_DAY, WEEKDAYS, slotKey, slotLabel } from "@/lib/tz";

/**
 * Click or drag across the grid to mark when you're usually free.
 * Dragging from an empty cell paints, dragging from a filled cell erases.
 */
export function AvailabilityEditor({ initial, hour12 = false }: { initial: string[]; hour12?: boolean }) {
  const [selected, setSelected] = useState(() => new Set(initial));
  const paint = useRef<boolean | null>(null);

  useEffect(() => {
    const stop = () => (paint.current = null);
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, []);

  function apply(key: string, on: boolean) {
    setSelected((prev) => {
      if (prev.has(key) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function setRange(fromSlot: number, toSlot: number, days: number[]) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const d of days) for (let s = fromSlot; s < toSlot; s++) next.add(slotKey(d, s));
      return next;
    });
  }

  const slots = JSON.stringify([...selected].map((k) => k.split(":").map(Number)));

  return (
    <div>
      <input type="hidden" name="slots" value={slots} />

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <button type="button" className="rounded border border-stone-300 px-2 py-1 hover:bg-stone-100" onClick={() => setRange(36, 46, [0, 1, 2, 3, 4])}>
          + Weekday evenings ({hour12 ? "6–11 pm" : "18–23"})
        </button>
        <button type="button" className="rounded border border-stone-300 px-2 py-1 hover:bg-stone-100" onClick={() => setRange(24, 46, [5, 6])}>
          + Weekend afternoons &amp; evenings ({hour12 ? "12–11 pm" : "12–23"})
        </button>
        <button type="button" className="rounded border border-stone-300 px-2 py-1 hover:bg-stone-100" onClick={() => setSelected(new Set())}>
          Clear all
        </button>
      </div>

      <div className="select-none overflow-x-auto rounded-md border border-stone-200">
        <table className="w-full border-collapse text-xs" onPointerLeave={() => (paint.current = null)}>
          <thead>
            <tr>
              <th className="w-14" />
              {WEEKDAYS.map((d) => (
                <th key={d} className="py-1 font-medium text-stone-600">{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: SLOTS_PER_DAY }, (_, slot) => (
              <tr key={slot}>
                <td className="pr-2 text-right align-top leading-none text-stone-400">
                  {slot % 2 === 0 ? slotLabel(slot, hour12) : ""}
                </td>
                {WEEKDAYS.map((_, day) => {
                  const key = slotKey(day, slot);
                  const on = selected.has(key);
                  return (
                    <td
                      key={day}
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`${WEEKDAYS[day]} ${slotLabel(slot, hour12)}`}
                      tabIndex={0}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        paint.current = !on;
                        apply(key, !on);
                      }}
                      onPointerEnter={() => {
                        if (paint.current !== null) apply(key, paint.current);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === " " || e.key === "Enter") {
                          e.preventDefault();
                          apply(key, !on);
                        }
                      }}
                      className={`h-4 cursor-pointer border-l border-stone-100 ${slot % 2 === 0 ? "border-t border-t-stone-200" : ""} ${on ? "bg-emerald-500" : "bg-white hover:bg-emerald-100"}`}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-stone-500">{selected.size / 2} hours a week selected.</p>
    </div>
  );
}
