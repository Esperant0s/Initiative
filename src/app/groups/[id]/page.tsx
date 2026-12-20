import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyButton } from "@/components/copy-button";
import { Heatmap } from "@/components/heatmap";
import { type Rsvp, SessionItem } from "@/components/session-item";
import { requireUser, str } from "@/lib/session";
import { formatInZone, formatRangeInZone } from "@/lib/timezones";
import { type MemberAvailability, SLOT_MINUTES, addDays, awayToBusy, bestWindows, buildHeatmap, hoursAgoIso, mondayOf, slotKey, toLocalInputValue, zonedToUtc } from "@/lib/tz";
import { card, errorBox, input, label, okBox, primaryButton, secondaryButton } from "@/lib/ui";
import {
  createPoll,
  deleteGroup,
  leaveGroup,
  renameGroup,
  removeMember,
  resetInvite,
  saveReminderSettings,
  scheduleSession,
  testDiscord,
} from "../actions";

export default function GroupPage(props: PageProps<"/groups/[id]">) {
  return (
    <Suspense>
      <GroupContent {...props} />
    </Suspense>
  );
}

type Member = { user_id: string; role: string; profiles: { display_name: string; timezone: string } | null };

async function GroupContent({ params, searchParams }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, userId, timezone, hour12 } = await requireUser(`/groups/${id}`);

  const { data: group } = await supabase.from("groups").select("id, name, owner_id, invite_code").eq("id", id).maybeSingle();
  if (!group) notFound();

  const isOwner = group.owner_id === userId;
  const recentCutoff = hoursAgoIso(12);
  const now = Date.parse(recentCutoff) + 12 * 3600_000;
  const [{ data: memberRows }, { data: polls }, { data: sessions }, { data: reminderInfo }, { data: settings }] = await Promise.all([
    supabase.from("group_members").select("user_id, role, profiles (display_name, timezone)").eq("group_id", id).order("joined_at"),
    supabase.from("polls").select("id, title, closed, closes_at, created_at").eq("group_id", id).order("created_at", { ascending: false }),
    supabase.from("sessions").select("id, title, notes, starts_at, duration_minutes, created_by, series_id").eq("group_id", id).gte("starts_at", recentCutoff).order("starts_at").limit(10),
    supabase.rpc("group_reminder_info", { gid: id }),
    isOwner
      ? supabase.from("group_settings").select("discord_webhook_url, remind_hours_before, announce").eq("group_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const sessionIds = (sessions ?? []).map((s) => s.id);
  const { data: rsvps } = sessionIds.length
    ? await supabase.from("session_rsvps").select("session_id, user_id, answer").in("session_id", sessionIds)
    : { data: [] as { session_id: string; user_id: string; answer: string }[] };
  const { data: seriesRows } = await supabase.from("session_series").select("id, interval_weeks, created_by").eq("group_id", id);
  const seriesById = new Map((seriesRows ?? []).map((r) => [r.id, r]));
  const info = (reminderInfo as { discord_enabled: boolean; remind_hours_before: number }[] | null)?.[0];
  const members = (memberRows ?? []) as unknown as Member[];
  const memberIds = members.map((m) => m.user_id);

  const weekOffset = Math.max(-4, Math.min(12, Number.parseInt(str(sp.week) ?? "0", 10) || 0));
  const monday = mondayOf(new Date(), timezone, weekOffset);
  const weekStart = zonedToUtc(monday, 0, timezone);
  const weekEnd = zonedToUtc(addDays(monday, 7), 0, timezone);

  // Away dates are whole days in each person's zone; a day either side catches every zone.
  const weekFirstDay = toLocalInputValue(new Date(weekStart.getTime() - 86400_000), "UTC").slice(0, 10);
  const weekLastDay = toLocalInputValue(new Date(weekEnd.getTime() + 86400_000), "UTC").slice(0, 10);
  const [{ data: slots }, { data: busyRows }, { data: awayRows }] = await Promise.all([
    supabase.from("weekly_availability").select("user_id, weekday, slot").in("user_id", memberIds),
    supabase
      .from("calendar_busy")
      .select("user_id, starts_at, ends_at")
      .in("user_id", memberIds)
      .lt("starts_at", weekEnd.toISOString())
      .gt("ends_at", weekStart.toISOString()),
    supabase
      .from("away_periods")
      .select("user_id, starts_on, ends_on, note")
      .in("user_id", memberIds)
      .lte("starts_on", weekLastDay)
      .gte("ends_on", weekFirstDay),
  ]);

  const availability: MemberAvailability[] = members.map((m) => ({
    id: m.user_id,
    timezone: m.profiles?.timezone ?? "UTC",
    slots: new Set((slots ?? []).filter((s) => s.user_id === m.user_id).map((s) => slotKey(s.weekday, s.slot))),
    busy: [
      ...(busyRows ?? [])
        .filter((b) => b.user_id === m.user_id)
        .map((b) => [Date.parse(b.starts_at), Date.parse(b.ends_at)] as [number, number]),
      ...(awayRows ?? [])
        .filter((a) => a.user_id === m.user_id)
        .map((a) => awayToBusy(a.starts_on, a.ends_on, m.profiles?.timezone ?? "UTC")),
    ],
  }));
  const withCalendar = new Set((busyRows ?? []).map((b) => b.user_id)).size;
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.display_name ?? "?"]));
  const withAvailability = availability.filter((a) => a.slots.size > 0).length;

  const grid = buildHeatmap(monday, timezone, availability);
  const dayLabels = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i);
    return `${d.day}/${d.month}`;
  });
  // Times with the most people free, even when no time suits everyone (someone away
  // or busy used to hide the whole box). Times already over this week are left out.
  const best = bestWindows(grid, 2, 2, 50)
    .filter((w) => w.start.getTime() + (w.endSlot - w.startSlot) * SLOT_MINUTES * 60_000 > now)
    .slice(0, 5);
  const everyoneFits = best.length > 0 && best[0].available.length === members.length;

  const h = await headers();
  const origin = h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const inviteUrl = `${origin}/join/${group.invite_code}`;

  const error = str(sp.error);
  const message = str(sp.message);
  const weekLabel = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : weekOffset === -1 ? "Last week" : `Week of ${dayLabels[0]}`;

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <Link href="/dashboard" className="text-sm text-stone-500 hover:underline">&larr; Dashboard</Link>
      <h1 className="mt-2 mb-6 text-3xl font-semibold">{group.name}</h1>

      {error && <p role="alert" className={errorBox}>{error}</p>}
      {message && <p role="status" className={okBox}>{message}</p>}

      <section className={`${card} mb-6`}>
        <h2 className="mb-1 text-lg font-medium">Invite people</h2>
        <p className="mb-3 text-sm text-stone-600">Anyone with this link can join after making an account.</p>
        <div className="flex gap-2">
          <input readOnly value={inviteUrl} className={`${input} font-mono text-sm`} aria-label="Invite link" />
          <CopyButton text={inviteUrl} className={`${secondaryButton} shrink-0`} />
        </div>
        {isOwner && (
          <form action={resetInvite} className="mt-2">
            <input type="hidden" name="group_id" value={id} />
            <button className="text-xs text-stone-500 underline">Make a new link (the old one stops working)</button>
          </form>
        )}
      </section>

      <section className={`${card} mb-6`}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-medium">When is everyone free?</h2>
          <div className="flex items-center gap-2 text-sm">
            <Link href={`?week=${weekOffset - 1}`} className={secondaryButton} aria-label="Previous week">&larr;</Link>
            <span className="w-28 text-center">{weekLabel}</span>
            <Link href={`?week=${weekOffset + 1}`} className={secondaryButton} aria-label="Next week">&rarr;</Link>
          </div>
        </div>
        <p className="mb-4 text-sm text-stone-600">
          {withAvailability} of {members.length} members have set their availability. Shown in your time zone
          ({timezone.replaceAll("_", " ")}).{withCalendar > 0 && ` Calendar events from ${withCalendar} ${withCalendar === 1 ? "person" : "people"} count as busy.`} Tap or hover
          a square to see who&apos;s free.{" "}
          <Link href={`/availability?back=/groups/${id}`} className="underline">Edit yours</Link> or{" "}
          <Link href={`/availability?back=/groups/${id}#away`} className="underline">add days you&apos;re away</Link>.
        </p>

        {best.length > 0 && (
          <div className="mb-4 rounded-md bg-emerald-50 p-3 text-sm">
            <p className="mb-1 font-medium text-emerald-900">
              {everyoneFits ? "Best times" : "Closest times (no time works for everyone)"} {weekLabel.toLowerCase()}
            </p>
            <ul className="space-y-0.5 text-emerald-900">
              {best.map((w) => (
                <li key={w.start.toISOString()}>
                  {formatRangeInZone(w.start, (w.endSlot - w.startSlot) * SLOT_MINUTES, timezone, hour12)}{" "}
                  <span className="text-emerald-700">
                    · {w.available.length === members.length ? "everyone" : w.available.map((i) => names[i]).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(awayRows ?? []).length > 0 && (
          <p className="mb-3 text-sm text-stone-600">
            <span className="font-medium">Away this week:</span>{" "}
            {[...new Set((awayRows ?? []).map((a) => names[a.user_id]))].join(", ")}.
          </p>
        )}

        <Heatmap grid={grid} dayLabels={dayLabels} names={names} total={members.length} hour12={hour12} />
      </section>

      <section id="sessions" className={`${card} mb-6`}>
        <h2 className="mb-1 text-lg font-medium">Upcoming sessions</h2>
        <p className="mb-3 text-sm text-stone-600">
          {info?.discord_enabled
            ? `Reminders go to Discord and by email ${info.remind_hours_before} hours before.`
            : `Email reminders go out ${info?.remind_hours_before ?? 24} hours before.`}{" "}
          Schedule from a poll&apos;s winning time, or add one here.
        </p>
        {(sessions ?? []).length === 0 ? (
          <p className="mb-4 text-sm text-stone-500">Nothing scheduled yet.</p>
        ) : (
          <ul className="mb-4 divide-y divide-stone-100">
            {(sessions ?? []).map((s) => (
              <SessionItem
                key={s.id}
                session={s}
                groupId={id}
                timezone={timezone}
                hour12={hour12}
                canManage={isOwner || s.created_by === userId}
                series={s.series_id ? seriesById.get(s.series_id) : undefined}
                canStopSeries={isOwner || seriesById.get(s.series_id ?? "")?.created_by === userId}
                members={members.map((m) => ({ id: m.user_id, name: m.profiles?.display_name ?? "?" }))}
                answers={new Map((rsvps ?? []).filter((r) => r.session_id === s.id).map((r) => [r.user_id, r.answer as Rsvp]))}
                userId={userId}
                past={Date.parse(s.starts_at) < now}
              />
            ))}
          </ul>
        )}
        <details className="rounded-md border border-stone-200 p-4">
          <summary className="cursor-pointer font-medium">Schedule a session</summary>
          <form action={scheduleSession} className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <input type="hidden" name="group_id" value={id} />
            <div>
              <label htmlFor="s_title" className={label}>Title</label>
              <input id="s_title" name="title" required maxLength={120} placeholder="Session 13" className={input} />
            </div>
            <div>
              <label htmlFor="s_start" className={label}>Starts (your time)</label>
              <input id="s_start" name="starts_at" type="datetime-local" required className={input} />
            </div>
            <div className="w-24">
              <label htmlFor="s_hours" className={label}>Hours</label>
              <input id="s_hours" name="duration_hours" type="number" min={0.5} max={24} step={0.5} defaultValue={4} className={input} />
            </div>
            <div className="grid gap-4 sm:col-span-3 sm:grid-cols-2">
              <div>
                <label htmlFor="s_repeat" className={label}>Repeat</label>
                <select id="s_repeat" name="repeat_weeks" defaultValue="0" className={input}>
                  <option value="0">Doesn&apos;t repeat</option>
                  <option value="1">Every week</option>
                  <option value="2">Every 2 weeks</option>
                  <option value="3">Every 3 weeks</option>
                  <option value="4">Every 4 weeks</option>
                </select>
              </div>
              <div>
                <label htmlFor="s_until" className={label}>Repeat until (optional)</label>
                <input id="s_until" name="until_date" type="date" className={input} />
              </div>
              <p className="text-xs text-stone-500 sm:col-span-2">
                Repeating sessions show up about 8 weeks ahead. Cancel one to skip that week.
              </p>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="s_notes" className={label}>Note (optional)</label>
              <textarea id="s_notes" name="notes" rows={2} maxLength={2000} placeholder="Bring your character sheet" className={input} />
            </div>
            <button className={`${primaryButton} sm:col-span-3 sm:justify-self-start`}>Schedule</button>
          </form>
        </details>
      </section>

      <section id="polls" className={`${card} mb-6`}>
        <h2 className="mb-3 text-lg font-medium">Date polls</h2>
        {(polls ?? []).length === 0 ? (
          <p className="mb-4 text-sm text-stone-600">No polls yet. Propose a few dates and let everyone vote.</p>
        ) : (
          <ul className="mb-4 divide-y divide-stone-100">
            {(polls ?? []).map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <Link href={`/groups/${id}/polls/${p.id}`} className="font-medium hover:underline">{p.title}</Link>
                <span className={`text-xs ${p.closed ? "text-stone-400" : "text-emerald-700"}`}>
                  {p.closed ? "Closed" : p.closes_at ? `Open until ${formatInZone(new Date(p.closes_at), timezone, hour12)}` : "Open"}
                </span>
              </li>
            ))}
          </ul>
        )}

        <details className="rounded-md border border-stone-200 p-4">
          <summary className="cursor-pointer font-medium">New poll</summary>
          <form action={createPoll} className="mt-4 space-y-4">
            <input type="hidden" name="group_id" value={id} />
            <div>
              <label htmlFor="title" className={label}>Title</label>
              <input id="title" name="title" required maxLength={120} placeholder="Session 13, or Saturday hike" className={input} />
            </div>
            <div>
              <label className={label}>Proposed start times (in your time zone)</label>
              <div className="grid gap-2 sm:grid-cols-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <input key={i} type="datetime-local" name="starts_at" required={i === 0} aria-label={`Option ${i + 1}`} className={input} />
                ))}
              </div>
              <p className="mt-1 text-xs text-stone-500">Leave extra boxes empty. Tip: pick from the best times above.</p>
            </div>
            <div className="max-w-40">
              <label htmlFor="duration_hours" className={label}>Length (hours)</label>
              <input id="duration_hours" name="duration_hours" type="number" min={0.5} max={24} step={0.5} defaultValue={4} className={input} />
            </div>
            <div className="max-w-64">
              <label htmlFor="closes_at" className={label}>Voting closes (optional)</label>
              <input id="closes_at" name="closes_at" type="datetime-local" className={input} />
              <p className="mt-1 text-xs text-stone-500">
                A day before, anyone who hasn&apos;t voted gets a nudge. At the deadline the poll closes and the result is
                posted to Discord.
              </p>
            </div>
            <button className={primaryButton}>Create poll</button>
          </form>
        </details>
      </section>

      {isOwner && (
        <section id="reminders" className={`${card} mb-6`}>
          <h2 className="mb-1 text-lg font-medium">Reminder settings</h2>
          <p className="mb-4 text-sm text-stone-600">
            Only you can see this. To post reminders in Discord: in your server, open the channel&apos;s settings, go to
            Integrations, then Webhooks, create a webhook and copy its URL here. Discord shows the time in each
            player&apos;s own time zone.
          </p>
          <form action={saveReminderSettings} className="space-y-4">
            <input type="hidden" name="group_id" value={id} />
            <div>
              <label htmlFor="webhook" className={label}>Discord webhook URL (optional)</label>
              <input
                id="webhook"
                name="discord_webhook_url"
                type="url"
                defaultValue={settings?.discord_webhook_url ?? ""}
                placeholder="https://discord.com/api/webhooks/…"
                className={`${input} font-mono text-sm`}
              />
            </div>
            <div className="w-48">
              <label htmlFor="hours_before" className={label}>Remind how many hours before?</label>
              <input id="hours_before" name="remind_hours_before" type="number" min={1} max={168} defaultValue={settings?.remind_hours_before ?? 24} className={input} />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="announce" defaultChecked={settings?.announce ?? true} className="mt-1" />
              <span>
                Also post new polls, new sessions, poll deadlines and poll results to Discord
              </span>
            </label>
            <button className={primaryButton}>Save</button>
          </form>
          {settings?.discord_webhook_url && (
            <form action={testDiscord} className="mt-3">
              <input type="hidden" name="group_id" value={id} />
              <button className={secondaryButton}>Send a test message to Discord</button>
            </form>
          )}
        </section>
      )}

      <section className={card}>
        <h2 className="mb-3 text-lg font-medium">Members</h2>
        <ul className="mb-4 divide-y divide-stone-100">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center justify-between py-2 text-sm">
              <span>
                <span className="font-medium">{m.profiles?.display_name}</span>
                {m.role === "owner" && <span className="ml-2 text-xs text-stone-500">Owner</span>}
                <span className="ml-2 text-xs text-stone-400">{m.profiles?.timezone.replaceAll("_", " ")}</span>
              </span>
              {isOwner && m.user_id !== userId && (
                <form action={removeMember}>
                  <input type="hidden" name="group_id" value={id} />
                  <input type="hidden" name="user_id" value={m.user_id} />
                  <button className="text-xs text-red-700 underline">Remove</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {isOwner ? (
          <>
            <details className="mb-2 text-xs">
              <summary className="cursor-pointer text-stone-500 underline">Rename this group…</summary>
              <form action={renameGroup} className="mt-2 flex gap-2">
                <input type="hidden" name="group_id" value={id} />
                <input name="name" required maxLength={80} defaultValue={group.name} className={`${input} text-sm`} aria-label="New group name" />
                <button className={`${secondaryButton} shrink-0`}>Save</button>
              </form>
            </details>
            <details className="text-xs">
              <summary className="cursor-pointer text-red-700 underline">Delete this group…</summary>
              <form action={deleteGroup} className="mt-2">
                <input type="hidden" name="group_id" value={id} />
                <p className="mb-2 text-stone-600">This removes the group, its polls and votes for everyone. It can&apos;t be undone.</p>
                <button className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800">Yes, delete {group.name}</button>
              </form>
            </details>
          </>
        ) : (
          <form action={leaveGroup}>
            <input type="hidden" name="group_id" value={id} />
            <button className="text-xs text-red-700 underline">Leave group</button>
          </form>
        )}
      </section>
    </main>
  );
}
