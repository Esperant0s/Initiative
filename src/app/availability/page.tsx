import Link from "next/link";
import { Suspense } from "react";
import { AvailabilityEditor } from "@/components/availability-editor";
import { requireUser, str } from "@/lib/session";
import { slotKey, toLocalInputValue } from "@/lib/tz";
import { card, errorBox, input, label, okBox, primaryButton, secondaryButton } from "@/lib/ui";
import { addAway, removeAway, saveAvailability } from "./actions";

export default function AvailabilityPage(props: PageProps<"/availability">) {
  return (
    <Suspense>
      <AvailabilityContent {...props} />
    </Suspense>
  );
}

async function AvailabilityContent({ searchParams }: Pick<PageProps<"/availability">, "searchParams">) {
  const params = await searchParams;
  const { supabase, userId, timezone, hour12 } = await requireUser("/availability");

  const { data } = await supabase.from("weekly_availability").select("weekday, slot").eq("user_id", userId);
  const initial = (data ?? []).map((r) => slotKey(r.weekday, r.slot));
  const today = toLocalInputValue(new Date(), timezone).slice(0, 10);
  const { data: away } = await supabase
    .from("away_periods")
    .select("id, starts_on, ends_on, note")
    .eq("user_id", userId)
    .gte("ends_on", today)
    .order("starts_on");

  const error = str(params.error);
  const back = str(params.back);

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <Link href={back ?? "/dashboard"} className="text-sm text-stone-500 hover:underline">&larr; Back</Link>
      <h1 className="mt-2 mb-1 text-2xl font-semibold">When are you usually free?</h1>
      <p className="mb-6 text-stone-600">
        Times are in your time zone, <strong>{timezone.replaceAll("_", " ")}</strong>. Your groups see them
        converted to their own time zones.
      </p>

      {error && <p role="alert" className={errorBox}>{error}</p>}
      {params.saved && <p role="status" className={okBox}>Saved.</p>}

      <form action={saveAvailability} className={card}>
        {back && <input type="hidden" name="back" value={back} />}
        <AvailabilityEditor initial={initial} hour12={hour12} />
        <button className={`${primaryButton} mt-4`}>Save availability</button>
      </form>

      <section id="away" className={`${card} mt-6 scroll-mt-6`}>
        <h2 className="mb-1 text-lg font-medium">Days you&apos;re away</h2>
        <p className="mb-4 text-sm text-stone-600">
          Holidays, work trips, a busy weekend: these days show as not free in all your groups, whatever your usual
          week says.
        </p>
        {params.away === "added" && <p role="status" className={okBox}>Added.</p>}
        {(away ?? []).length > 0 && (
          <ul className="mb-4 divide-y divide-stone-100">
            {(away ?? []).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-medium">{dayRange(a.starts_on, a.ends_on)}</span>
                  {a.note && <span className="ml-2 text-stone-600">{a.note}</span>}
                </span>
                <form action={removeAway}>
                  <input type="hidden" name="id" value={a.id} />
                  {back && <input type="hidden" name="back" value={back} />}
                  <button className="text-xs text-red-700 underline">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addAway} className="grid gap-3 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
          {back && <input type="hidden" name="back" value={back} />}
          <div>
            <label htmlFor="starts_on" className={label}>From</label>
            <input id="starts_on" name="starts_on" type="date" required min={today} className={input} />
          </div>
          <div>
            <label htmlFor="ends_on" className={label}>To (optional)</label>
            <input id="ends_on" name="ends_on" type="date" min={today} className={input} />
          </div>
          <div>
            <label htmlFor="note" className={label}>Note (optional)</label>
            <input id="note" name="note" maxLength={100} placeholder="Visiting family" className={input} />
          </div>
          <button className={secondaryButton}>Add</button>
        </form>
      </section>
    </main>
  );
}

/** "Mon 28 Dec" or "Mon 28 Dec – Sat 2 Jan". */
function dayRange(from: string, to: string): string {
  const fmt = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
}
