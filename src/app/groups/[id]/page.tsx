import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyButton } from "@/components/copy-button";
import { Heatmap } from "@/components/heatmap";
import { requireUser, str } from "@/lib/session";
import { formatRangeInZone } from "@/lib/timezones";
import { type MemberAvailability, SLOT_MINUTES, addDays, bestWindows, buildHeatmap, mondayOf, slotKey } from "@/lib/tz";
import { card, errorBox, input, label, okBox, primaryButton, secondaryButton } from "@/lib/ui";
import { createPoll, deleteGroup, leaveGroup, removeMember, resetInvite } from "../actions";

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
  const { supabase, userId, timezone } = await requireUser(`/groups/${id}`);

  const { data: group } = await supabase.from("groups").select("id, name, owner_id, invite_code").eq("id", id).maybeSingle();
  if (!group) notFound();

  const [{ data: memberRows }, { data: polls }] = await Promise.all([
    supabase.from("group_members").select("user_id, role, profiles (display_name, timezone)").eq("group_id", id).order("joined_at"),
    supabase.from("polls").select("id, title, closed, created_at").eq("group_id", id).order("created_at", { ascending: false }),
  ]);
  const members = (memberRows ?? []) as unknown as Member[];
  const memberIds = members.map((m) => m.user_id);

  const { data: slots } = await supabase.from("weekly_availability").select("user_id, weekday, slot").in("user_id", memberIds);

  const availability: MemberAvailability[] = members.map((m) => ({
    id: m.user_id,
    timezone: m.profiles?.timezone ?? "UTC",
    slots: new Set((slots ?? []).filter((s) => s.user_id === m.user_id).map((s) => slotKey(s.weekday, s.slot))),
  }));
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.display_name ?? "?"]));
  const withAvailability = availability.filter((a) => a.slots.size > 0).length;

  const weekOffset = Math.max(-4, Math.min(12, Number.parseInt(str(sp.week) ?? "0", 10) || 0));
  const monday = mondayOf(new Date(), timezone, weekOffset);
  const grid = buildHeatmap(monday, timezone, availability);
  const dayLabels = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i);
    return `${d.day}/${d.month}`;
  });
  const best = bestWindows(grid, Math.max(2, Math.min(members.length, withAvailability)));

  const isOwner = group.owner_id === userId;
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
        <h2 className="mb-1 text-lg font-medium">Invite your party</h2>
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
          ({timezone.replaceAll("_", " ")}). Hover a square to see who&apos;s free.{" "}
          <Link href={`/availability?back=/groups/${id}`} className="underline">Edit yours</Link>
        </p>

        {best.length > 0 && (
          <div className="mb-4 rounded-md bg-emerald-50 p-3 text-sm">
            <p className="mb-1 font-medium text-emerald-900">Best times this week</p>
            <ul className="space-y-0.5 text-emerald-900">
              {best.map((w) => (
                <li key={w.start.toISOString()}>
                  {formatRangeInZone(w.start, (w.endSlot - w.startSlot) * SLOT_MINUTES, timezone)}{" "}
                  <span className="text-emerald-700">
                    · {w.available.length === members.length ? "everyone" : w.available.map((i) => names[i]).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Heatmap grid={grid} dayLabels={dayLabels} names={names} total={members.length} />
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
                <span className={`text-xs ${p.closed ? "text-stone-400" : "text-emerald-700"}`}>{p.closed ? "Closed" : "Open"}</span>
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
              <input id="title" name="title" required maxLength={120} placeholder="Session 13: into the Underdark" className={input} />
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
            <button className={primaryButton}>Create poll</button>
          </form>
        </details>
      </section>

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
          <details className="text-xs">
            <summary className="cursor-pointer text-red-700 underline">Delete this group…</summary>
            <form action={deleteGroup} className="mt-2">
              <input type="hidden" name="group_id" value={id} />
              <p className="mb-2 text-stone-600">This removes the group, its polls and votes for everyone. It can&apos;t be undone.</p>
              <button className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800">Yes, delete {group.name}</button>
            </form>
          </details>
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
