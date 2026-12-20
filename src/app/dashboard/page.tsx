import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { CopyButton } from "@/components/copy-button";
import { GroupList } from "@/components/group-list";
import { InstallApp } from "@/components/install-app";
import { TimezoneField } from "@/components/timezone-field";
import { requireUser, str } from "@/lib/session";
import { allTimezones, formatInZone } from "@/lib/timezones";
import { card, errorBox, input, label, okBox, primaryButton, secondaryButton } from "@/lib/ui";
import { createGroup } from "../groups/actions";
import { logOut } from "../login/actions";
import { updateProfile } from "./actions";
import { removeCalendarFeed, resetFeedLink, saveCalendarFeed, syncCalendarNow } from "./calendar-actions";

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
  const { supabase, userId, displayName, timezone, emailReminders, clockChoice, hour12 } = await requireUser("/dashboard");

  // Your own order first (migration 0005), then oldest first. Before 0005 is
  // run the position column doesn't exist (42703), so fall back to join order.
  const membersQuery = () => supabase.from("group_members").select("role, groups (id, name)").eq("user_id", userId);
  const ordered = await membersQuery()
    .order("position", { ascending: true, nullsFirst: false })
    .order("joined_at", { ascending: true });
  const { data: memberships } =
    ordered.error?.code === "42703" ? await membersQuery().order("joined_at", { ascending: true }) : ordered;

  // Without generated types the joined row is untyped; each membership has one group.
  const rows = (memberships ?? []) as unknown as { role: string; groups: { id: string; name: string } | null }[];
  const groups = rows.flatMap((m) => (m.groups ? [{ ...m.groups, role: m.role }] : []));

  const { count: slotCount } = await supabase
    .from("weekly_availability")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);

  const [{ data: feed }, { data: token }, { count: busyCount }] = await Promise.all([
    supabase.from("calendar_feeds").select("url, last_synced_at, last_error").eq("user_id", userId).maybeSingle(),
    supabase.rpc("calendar_token"),
    supabase.from("calendar_busy").select("*", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  const h = await headers();
  const origin = h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const feedUrl = token ? `${origin}/api/calendar/${token}` : null;
  const calendarNote = { synced: "Calendar synced.", removed: "Calendar removed.", reset: "New feed link made. Re-subscribe with it." }[
    str(params.calendar) ?? ""
  ];

  const error = str(params.error);
  const message = str(params.message);

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12">
      <div className="mb-10 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Hi, {displayName}</h1>
        <form action={logOut}>
          <button className={secondaryButton}>Log out</button>
        </form>
      </div>

      {error && <p role="alert" className={errorBox}>{error}</p>}
      {message && <p role="status" className={okBox}>{message}</p>}

      <section className={`${card} mb-6`}>
        <h2 className="mb-4 text-lg font-medium">Your groups</h2>
        {groups.length === 0 ? (
          <p className="mb-4 text-sm text-stone-600">
            You&apos;re not in any groups yet. Create one below, or open an invite link from a friend.
          </p>
        ) : (
          <GroupList groups={groups} />
        )}
        <form action={createGroup} className="flex gap-2">
          <input name="name" required maxLength={80} placeholder="New group name, e.g. Tuesday D&amp;D, Book club, Ski trip" className={input} aria-label="New group name" />
          <button className={`${primaryButton} shrink-0`}>Create</button>
        </form>
      </section>

      <InstallApp />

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

      <section id="calendars" className={`${card} mb-6`}>
        <h2 className="mb-1 text-lg font-medium">Calendars</h2>
        {calendarNote && <p role="status" className={okBox}>{calendarNote}</p>}

        <h3 className="mt-4 mb-1 font-medium">Import your busy times</h3>
        <p className="mb-3 text-sm text-stone-600">
          Paste your calendar&apos;s private link and its events will count as busy on group heatmaps. Only the
          times are stored, never event names. It refreshes every few hours.
        </p>
        <details className="mb-3 text-sm text-stone-600">
          <summary className="cursor-pointer">Where do I find the link?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>Google Calendar</strong> (on a computer): Settings, then click your calendar on the left, then
              copy <em>Secret address in iCal format</em>.
            </li>
            <li>
              <strong>Apple iCloud Calendar</strong>: on icloud.com/calendar, click the share icon next to a calendar,
              turn on <em>Public Calendar</em> and copy the link.
            </li>
            <li>
              <strong>Outlook</strong>: Settings, Calendar, Shared calendars, <em>Publish a calendar</em>, choose
              &quot;Can view when I&apos;m busy&quot;, then copy the ICS link.
            </li>
          </ul>
        </details>
        <form action={saveCalendarFeed} className="flex gap-2">
          <input
            name="url"
            type="text"
            inputMode="url"
            required
            defaultValue={feed?.url ?? ""}
            placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
            className={`${input} font-mono text-sm`}
            aria-label="Calendar link"
          />
          <button className={`${primaryButton} shrink-0`}>{feed ? "Update" : "Import"}</button>
        </form>
        {feed && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-stone-500">
            <span>
              {feed.last_error
                ? `Last sync failed: ${feed.last_error}`
                : feed.last_synced_at
                  ? `Last synced ${formatInZone(new Date(feed.last_synced_at), timezone, hour12)}, ${busyCount ?? 0} busy blocks.`
                  : "Not synced yet."}
            </span>
            <form action={syncCalendarNow}>
              <button className="underline">Sync now</button>
            </form>
            <form action={removeCalendarFeed}>
              <button className="text-red-700 underline">Remove</button>
            </form>
          </div>
        )}

        {feedUrl && (
          <>
            <h3 className="mt-6 mb-1 font-medium">Put your sessions in your calendar</h3>
            <p className="mb-3 text-sm text-stone-600">
              Subscribe to this link in Google Calendar (<em>Other calendars, +, From URL</em>), Apple Calendar (
              <em>File, New Calendar Subscription</em>) or Outlook (<em>Add calendar, Subscribe from web</em>). Every
              session from all your groups shows up and stays up to date. Keep the link private.
            </p>
            <div className="flex gap-2">
              <input readOnly value={feedUrl} className={`${input} font-mono text-sm`} aria-label="Your calendar feed link" />
              <CopyButton text={feedUrl} className={`${secondaryButton} shrink-0`} />
            </div>
            <form action={resetFeedLink} className="mt-2">
              <button className="text-xs text-stone-500 underline">Make a new link (the old one stops working)</button>
            </form>
          </>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-medium">Profile</h2>
        <p className="mb-4 text-sm text-stone-600">
          Times across the app are shown in your time zone. Right now it&apos;s{" "}
          <strong>{formatInZone(new Date(), timezone, hour12)}</strong> for you.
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
          <div>
            <label htmlFor="clock" className={label}>Clock</label>
            <select id="clock" name="clock" defaultValue={clockChoice} className={input}>
              <option value="auto">Automatic (follow my browser&apos;s language)</option>
              <option value="12">12-hour (7:30 pm)</option>
              <option value="24">24-hour (19:30)</option>
            </select>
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
