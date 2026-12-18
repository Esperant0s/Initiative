import Link from "next/link";
import { Suspense } from "react";
import { TimezoneField } from "@/components/timezone-field";
import { requireUser, str } from "@/lib/session";
import { allTimezones, formatInZone } from "@/lib/timezones";
import { card, errorBox, input, label, okBox, primaryButton, secondaryButton } from "@/lib/ui";
import { createGroup } from "../groups/actions";
import { logOut } from "../login/actions";
import { updateProfile } from "./actions";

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
  const { supabase, userId, displayName, timezone, emailReminders } = await requireUser("/dashboard");

  const { data: memberships } = await supabase
    .from("group_members")
    .select("role, groups (id, name)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true });

  // Without generated types the joined row is untyped; each membership has one group.
  const rows = (memberships ?? []) as unknown as { role: string; groups: { id: string; name: string } | null }[];
  const groups = rows.flatMap((m) => (m.groups ? [{ ...m.groups, role: m.role }] : []));

  const { count: slotCount } = await supabase
    .from("weekly_availability")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);

  const error = str(params.error);

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12">
      <div className="mb-10 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Hi, {displayName}</h1>
        <form action={logOut}>
          <button className={secondaryButton}>Log out</button>
        </form>
      </div>

      {error && <p role="alert" className={errorBox}>{error}</p>}

      <section className={`${card} mb-6`}>
        <h2 className="mb-4 text-lg font-medium">Your groups</h2>
        {groups.length === 0 ? (
          <p className="mb-4 text-sm text-stone-600">
            You&apos;re not in any groups yet. Create one below, or open an invite link from a friend.
          </p>
        ) : (
          <ul className="mb-6 divide-y divide-stone-100">
            {groups.map((g) => (
              <li key={g.id} className="flex items-center justify-between py-2">
                <Link href={`/groups/${g.id}`} className="font-medium underline-offset-2 hover:underline">
                  {g.name}
                </Link>
                {g.role === "owner" && <span className="text-xs text-stone-500">Owner</span>}
              </li>
            ))}
          </ul>
        )}
        <form action={createGroup} className="flex gap-2">
          <input name="name" required maxLength={80} placeholder="New group name, e.g. Curse of the Tuesday Crew" className={input} aria-label="New group name" />
          <button className={`${primaryButton} shrink-0`}>Create</button>
        </form>
      </section>

      <section className={`${card} mb-6`}>
        <h2 className="mb-1 text-lg font-medium">Your weekly availability</h2>
        <p className="mb-4 text-sm text-stone-600">
          {slotCount
            ? `You've marked ${slotCount / 2} hours a week as free. Every group you're in uses this.`
            : "Mark when you're usually free each week. Every group you're in uses this."}
        </p>
        <Link href="/availability" className={secondaryButton}>
          {slotCount ? "Edit availability" : "Set availability"}
        </Link>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-medium">Profile</h2>
        <p className="mb-4 text-sm text-stone-600">
          Times across the app are shown in your time zone. Right now it&apos;s{" "}
          <strong>{formatInZone(new Date(), timezone)}</strong> for you.
        </p>

        {params.saved && <p role="status" className={okBox}>Saved.</p>}

        <form action={updateProfile} className="space-y-4">
          <div>
            <label htmlFor="display_name" className={label}>Display name</label>
            <input id="display_name" name="display_name" required maxLength={50} defaultValue={displayName} className={input} />
          </div>
          <div>
            <label className={label}>Time zone</label>
            <TimezoneField name="timezone" zones={allTimezones()} defaultValue={timezone} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="email_reminders" defaultChecked={emailReminders} className="h-4 w-4" />
            Email me a reminder before each session
          </label>
          <button type="submit" className={primaryButton}>Save</button>
        </form>
      </section>
    </main>
  );
}
