import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser, str } from "@/lib/session";
import { formatInZone, formatRangeInZone } from "@/lib/timezones";
import { card, errorBox, okBox, primaryButton, secondaryButton } from "@/lib/ui";
import { deletePoll, saveVotes, scheduleFromPoll, setPollClosed } from "../../../actions";

export default function PollPage(props: PageProps<"/groups/[id]/polls/[pollId]">) {
  return (
    <Suspense>
      <PollContent {...props} />
    </Suspense>
  );
}

const ANSWERS = [
  // Full class names so Tailwind can find them.
  { value: "yes", label: "Yes", on: "peer-checked:bg-emerald-600 peer-checked:text-white peer-checked:border-emerald-600" },
  { value: "maybe", label: "If needed", on: "peer-checked:bg-amber-400 peer-checked:text-stone-900 peer-checked:border-amber-400" },
  { value: "no", label: "No", on: "peer-checked:bg-stone-500 peer-checked:text-white peer-checked:border-stone-500" },
] as const;

type Vote = { option_id: string; user_id: string; answer: "yes" | "maybe" | "no" };
type Member = { user_id: string; profiles: { display_name: string } | null };

async function PollContent({ params, searchParams }: PageProps<"/groups/[id]/polls/[pollId]">) {
  const { id, pollId } = await params;
  const sp = await searchParams;
  const back = `/groups/${id}/polls/${pollId}`;
  const { supabase, userId, timezone, hour12 } = await requireUser(back);

  const { data: poll } = await supabase
    .from("polls")
    .select("id, title, closed, closes_at, created_by, group_id, groups (name, owner_id)")
    .eq("id", pollId)
    .eq("group_id", id)
    .maybeSingle();
  if (!poll) notFound();

  const [{ data: options }, { data: memberRows }] = await Promise.all([
    supabase.from("poll_options").select("id, starts_at, duration_minutes").eq("poll_id", pollId).order("starts_at"),
    supabase.from("group_members").select("user_id, profiles (display_name)").eq("group_id", id).order("joined_at"),
  ]);
  const optionIds = (options ?? []).map((o) => o.id);
  const { data: voteRows } = await supabase.from("poll_votes").select("option_id, user_id, answer").in("option_id", optionIds);

  const votes = (voteRows ?? []) as Vote[];
  const members = (memberRows ?? []) as unknown as Member[];
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.display_name ?? "?"]));
  const group = poll.groups as unknown as { name: string; owner_id: string } | null;
  const canManage = poll.created_by === userId || group?.owner_id === userId;

  const rows = (options ?? []).map((o) => {
    const mine = votes.find((v) => v.option_id === o.id && v.user_id === userId)?.answer;
    const by = (a: string) => votes.filter((v) => v.option_id === o.id && v.answer === a).map((v) => names[v.user_id] ?? "?");
    const yes = by("yes"), maybe = by("maybe"), no = by("no");
    return { ...o, mine, yes, maybe, no, score: yes.length * 2 + maybe.length };
  });
  const topScore = Math.max(0, ...rows.map((r) => r.score));
  const voters = new Set(votes.map((v) => v.user_id));
  const waitingOn = members.filter((m) => !voters.has(m.user_id)).map((m) => names[m.user_id]);

  const error = str(sp.error);

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <Link href={`/groups/${id}#polls`} className="text-sm text-stone-500 hover:underline">&larr; {group?.name ?? "Group"}</Link>
      <h1 className="mt-2 mb-1 text-3xl font-semibold">{poll.title}</h1>
      <p className="mb-6 text-sm text-stone-600">
        {poll.closed ? "This poll is closed." : "Pick an answer for every time, then save."}{" "}
        {!poll.closed && poll.closes_at && (
          <strong className="font-medium text-amber-800">Voting closes {formatInZone(new Date(poll.closes_at), timezone, hour12)}. </strong>
        )}
        Times are in your time zone (
        {timezone.replaceAll("_", " ")}).
      </p>

      {error && <p role="alert" className={errorBox}>{error}</p>}
      {sp.saved && <p role="status" className={okBox}>Votes saved.</p>}

      <form action={saveVotes} className={`${card} mb-6`}>
        <input type="hidden" name="group_id" value={id} />
        <input type="hidden" name="poll_id" value={pollId} />
        <ul className="divide-y divide-stone-100">
          {rows.map((r) => (
            <li key={r.id} className={`py-4 ${topScore > 0 && r.score === topScore ? "-mx-3 rounded-md bg-emerald-50 px-3" : ""}`}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">
                  {formatRangeInZone(new Date(r.starts_at), r.duration_minutes, timezone, hour12)}
                  {topScore > 0 && r.score === topScore && <span className="ml-2 text-xs text-emerald-700">Leading</span>}
                </span>
                <span className="text-xs text-stone-500">
                  {r.yes.length} yes · {r.maybe.length} if needed · {r.no.length} no
                </span>
              </div>
              {!poll.closed && (
                <fieldset className="mb-2 flex gap-2">
                  <legend className="sr-only">Your answer</legend>
                  {ANSWERS.map((a) => (
                    <label key={a.value} className="cursor-pointer">
                      <input type="radio" name={`vote:${r.id}`} value={a.value} defaultChecked={r.mine === a.value} className="peer sr-only" />
                      <span className={`inline-block rounded-full border border-stone-300 px-3 py-1 text-sm peer-focus-visible:ring-2 peer-focus-visible:ring-stone-400 ${a.on}`}>
                        {a.label}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              {canManage && (
                // Submits its own form below: a formAction button inside the votes form
                // loses its name/value, so the server never learned which time was picked.
                <button form={`schedule-${r.id}`} className="mb-2 text-xs font-medium text-emerald-800 underline">
                  Schedule this time
                </button>
              )}
              <p className="text-xs text-stone-500">
                {r.yes.length > 0 && <span className="mr-3">✓ {r.yes.join(", ")}</span>}
                {r.maybe.length > 0 && <span className="mr-3">~ {r.maybe.join(", ")}</span>}
                {r.no.length > 0 && <span>✗ {r.no.join(", ")}</span>}
              </p>
            </li>
          ))}
        </ul>
        {!poll.closed && <button className={`${primaryButton} mt-4`}>Save my votes</button>}
      </form>

      {canManage &&
        rows.map((r) => (
          <form key={r.id} id={`schedule-${r.id}`} action={scheduleFromPoll} hidden>
            <input type="hidden" name="group_id" value={id} />
            <input type="hidden" name="poll_id" value={pollId} />
            <input type="hidden" name="option_id" value={r.id} />
          </form>
        ))}

      {waitingOn.length > 0 && !poll.closed && (
        <p className="mb-6 text-sm text-stone-600">Still waiting on: {waitingOn.join(", ")}</p>
      )}

      {canManage && (
        <div className="flex flex-wrap items-center gap-3">
          <form action={setPollClosed}>
            <input type="hidden" name="group_id" value={id} />
            <input type="hidden" name="poll_id" value={pollId} />
            <input type="hidden" name="closed" value={poll.closed ? "false" : "true"} />
            <button className={secondaryButton}>{poll.closed ? "Reopen poll" : "Close poll"}</button>
          </form>
          <details className="text-sm">
            <summary className="cursor-pointer text-red-700 underline">Delete poll…</summary>
            <form action={deletePoll} className="mt-2">
              <input type="hidden" name="group_id" value={id} />
              <input type="hidden" name="poll_id" value={pollId} />
              <button className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800">Yes, delete it and its votes</button>
            </form>
          </details>
        </div>
      )}
    </main>
  );
}
