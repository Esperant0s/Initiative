import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TimezoneField } from "@/components/timezone-field";
import { createClient } from "@/lib/supabase/server";
import { allTimezones, formatInZone } from "@/lib/timezones";
import { logOut } from "../login/actions";
import { updateProfile } from "./actions";

const input = "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-stone-900";
const label = "block text-sm font-medium text-stone-700 mb-1";

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  // Reads cookies and the URL, so it renders per request inside a Suspense boundary.
  return (
    <Suspense>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardContent({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  const params = await searchParams;
  const supabase = await createClient();

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect("/login?next=/dashboard");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, timezone")
    .eq("id", userId)
    .single();

  const timezone = profile?.timezone ?? "UTC";
  const error = typeof params.error === "string" ? params.error : undefined;

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12">
      <div className="mb-10 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Hi, {profile?.display_name ?? "adventurer"}</h1>
        <form action={logOut}>
          <button className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100">Log out</button>
        </form>
      </div>

      <section className="mb-10 rounded-lg border border-stone-200 p-6">
        <h2 className="mb-1 text-lg font-medium">Your groups</h2>
        <p className="text-sm text-stone-600">
          Groups, invite links, availability and date polls arrive in the next step.
        </p>
      </section>

      <section className="rounded-lg border border-stone-200 p-6">
        <h2 className="mb-1 text-lg font-medium">Profile</h2>
        <p className="mb-4 text-sm text-stone-600">
          Times across the app are shown in your time zone. Right now it&apos;s{" "}
          <strong>{formatInZone(new Date(), timezone)}</strong> for you.
        </p>

        {error && <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {params.saved && <p role="status" className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>}

        <form action={updateProfile} className="space-y-4">
          <div>
            <label htmlFor="display_name" className={label}>Display name</label>
            <input id="display_name" name="display_name" required maxLength={50} defaultValue={profile?.display_name ?? ""} className={input} />
          </div>
          <div>
            <label className={label}>Time zone</label>
            <TimezoneField name="timezone" zones={allTimezones()} defaultValue={timezone} />
          </div>
          <button type="submit" className="rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">Save</button>
        </form>
      </section>
    </main>
  );
}
