"use client";

import { useState } from "react";
import { type HeatCell, WEEKDAYS, slotLabel } from "@/lib/tz";

/** Partly free, from a few people to all but one; each step is its own colour. */
const PARTIAL = ["bg-emerald-100", "bg-emerald-200", "bg-emerald-300", "bg-emerald-400", "bg-emerald-500"];

/** Colour from white (nobody) to deep green (everyone). */
function shade(count: number, total: number): string {
  if (count === 0 || total === 0) return "bg-white";
  if (count === total) return "bg-emerald-700";
  return PARTIAL[Math.min(PARTIAL.length - 1, Math.floor((count / total) * PARTIAL.length))];
}

/** Key for the colours: one swatch per head count in a group of up to 6, ranges in a big one. */
function Legend({ total }: { total: number }) {
  const items =
    total <= 6
      ? Array.from({ length: total + 1 }, (_, n) => ({
          className: shade(n, total),
          label: n === 0 ? "Nobody" : n === total ? `All ${total}` : `${n}`,
        }))
      : [
          { className: shade(0, total), label: "Nobody" },
          ...["A few", "Some", "About half", "Most", "Almost all"].map((label, i) => ({ className: PARTIAL[i], label })),
          { className: shade(total, total), label: "Everyone" },
        ];
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
      <span className="font-medium">People free:</span>
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1">
          <span aria-hidden="true" className={`inline-block h-3 w-4 rounded-sm border border-stone-300 ${it.className}`} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/**
 * Week grid of who's free. Hovering shows a tooltip on computers; tapping (or
 * clicking) a square shows who's free and who isn't underneath, which is how
 * it works on phones.
 */
export function Heatmap({
  grid,
  dayLabels,
  names,
  total,
  hour12 = false,
}: {
  grid: HeatCell[][];
  dayLabels: string[];
  names: Record<string, string>;
  total: number;
  hour12?: boolean;
}) {
  const [picked, setPicked] = useState<{ day: number; slot: number } | null>(null);
  const cell = picked ? grid[picked.day][picked.slot] : null;
  const free = cell ? cell.available.map((id) => names[id] ?? "?") : [];
  const notFree = cell ? Object.entries(names).filter(([id]) => !cell.available.includes(id)).map(([, n]) => n) : [];

  return (
    <div>
      {total > 0 && <Legend total={total} />}
      <div className="overflow-x-auto rounded-md border border-stone-200">
        <table className="w-full table-fixed border-collapse text-xs">
          <thead>
            <tr>
              <th className="w-14" />
              {WEEKDAYS.map((d, i) => (
                <th key={d} className="py-1 font-medium text-stone-600">
                  {d}
                  <span className="block font-normal text-stone-400">{dayLabels[i]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid[0].map((_, slot) => (
              <tr key={slot}>
                <td className="pr-2 text-right align-top leading-none text-stone-400">
                  {slot % 2 === 0 ? slotLabel(slot, hour12) : ""}
                </td>
                {grid.map((row, day) => {
                  const who = row[slot].available.map((id) => names[id] ?? "?");
                  const label = `${WEEKDAYS[day]} ${slotLabel(slot, hour12)}: ${who.length}/${total} free${who.length ? ` (${who.join(", ")})` : ""}`;
                  const isPicked = picked?.day === day && picked.slot === slot;
                  return (
                    <td
                      key={day}
                      className={`border-l border-stone-100 p-0 ${slot % 2 === 0 ? "border-t border-t-stone-200" : ""} ${shade(who.length, total)}`}
                    >
                      <button
                        type="button"
                        title={label}
                        aria-label={label}
                        aria-pressed={isPicked}
                        onClick={() => setPicked(isPicked ? null : { day, slot })}
                        className={`block h-5 w-full cursor-pointer sm:h-4 ${isPicked ? "outline-2 -outline-offset-2 outline-stone-900" : ""}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div aria-live="polite" className={`${picked ? "sticky bottom-2 z-10" : ""} mt-2 min-h-10 text-sm`}>
        {picked && cell ? (
          <div className="flex items-start justify-between gap-2 rounded-md border border-stone-200 bg-stone-100 p-2 shadow-sm">
            <p>
              <span className="font-medium">
                {WEEKDAYS[picked.day]} {dayLabels[picked.day]}, {slotLabel(picked.slot, hour12)}
              </span>
              <span className="ml-1 text-stone-600">
                · {free.length} of {total} free
              </span>
              {free.length > 0 && <span className="block text-emerald-800">Free: {free.join(", ")}</span>}
              {notFree.length > 0 && <span className="block text-stone-500">Not free: {notFree.join(", ")}</span>}
            </p>
            <button type="button" onClick={() => setPicked(null)} className="text-xs text-stone-500 underline">
              Close
            </button>
          </div>
        ) : (
          <p className="text-xs text-stone-400">Tap a square to see who&apos;s free then.</p>
        )}
      </div>
    </div>
  );
}
