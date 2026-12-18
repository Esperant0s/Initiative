import { type HeatCell, WEEKDAYS, slotLabel } from "@/lib/tz";

/** Colour from white (nobody) to deep green (everyone). */
function shade(count: number, total: number): string {
  if (count === 0 || total === 0) return "bg-white";
  if (count === total) return "bg-emerald-600";
  const r = count / total;
  if (r >= 0.75) return "bg-emerald-400";
  if (r >= 0.5) return "bg-emerald-300";
  if (r >= 0.25) return "bg-emerald-200";
  return "bg-emerald-100";
}

export function Heatmap({
  grid,
  dayLabels,
  names,
  total,
}: {
  grid: HeatCell[][];
  dayLabels: string[];
  names: Record<string, string>;
  total: number;
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-stone-200">
      <table className="w-full border-collapse text-xs">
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
                {slot % 2 === 0 ? slotLabel(slot) : ""}
              </td>
              {grid.map((row, day) => {
                const cell = row[slot];
                const who = cell.available.map((id) => names[id] ?? "?");
                return (
                  <td
                    key={day}
                    title={`${WEEKDAYS[day]} ${slotLabel(slot)}: ${who.length}/${total} free${who.length ? ` (${who.join(", ")})` : ""}`}
                    className={`h-4 border-l border-stone-100 ${slot % 2 === 0 ? "border-t border-t-stone-200" : ""} ${shade(who.length, total)}`}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
