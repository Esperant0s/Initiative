import Link from "next/link";
import { Suspense } from "react";
import { AvailabilityEditor } from "@/components/availability-editor";
import { requireUser, str } from "@/lib/session";
import { slotKey } from "@/lib/tz";
import { card, errorBox, okBox, primaryButton } from "@/lib/ui";
import { saveAvailability } from "./actions";

export default function AvailabilityPage(props: PageProps<"/availability">) {
  return (
    <Suspense>
      <AvailabilityContent {...props} />
    </Suspense>
  );
}

async function AvailabilityContent({ searchParams }: Pick<PageProps<"/availability">, "searchParams">) {
  const params = await searchParams;
  const { supabase, userId, timezone } = await requireUser("/availability");

  const { data } = await supabase.from("weekly_availability").select("weekday, slot").eq("user_id", userId);
  const initial = (data ?? []).map((r) => slotKey(r.weekday, r.slot));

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
        <AvailabilityEditor initial={initial} />
        <button className={`${primaryButton} mt-4`}>Save availability</button>
      </form>
    </main>
  );
}
