import { cancelSession, setRsvp, stopSeries, updateSession } from "@/app/groups/actions";
import { repeatLabel } from "@/lib/series";
import { formatRangeInZone } from "@/lib/timezones";
import { toLocalInputValue } from "@/lib/tz";
import { input, label, secondaryButton } from "@/lib/ui";

export type Rsvp = "yes" | "maybe" | "no";

export type SessionRow = {
  id: string;
  title: string;
  notes: string | null;
  starts_at: string;
  duration_minutes: number;
  created_by: string;
};

const CHOICES: { answer: Rsvp; label: string; on: string }[] = [
  { answer: "yes", label: "Going", on: "border-emerald-600 bg-emerald-50 text-emerald-900" },
  { answer: "maybe", label: "Maybe", on: "border-amber-500 bg-amber-50 text-amber-900" },
  { answer: "no", label: "Can't make it", on: "border-red-600 bg-red-50 text-red-800" },
];

/** One scheduled session: when, the note, who's coming, your answer, and edit/cancel for its organiser. */
export function SessionItem({
  session: s,
  groupId,
  timezone,
  hour12 = false,
  canManage,
  members,
  answers,
  userId,
  past,
  series,
  canStopSeries,
}: {
  session: SessionRow;
  groupId: string;
  timezone: string;
  hour12?: boolean;
  canManage: boolean;
  members: { id: string; name: string }[];
  answers: Map<string, Rsvp>;
  userId: string;
  /** Already started, so answering no longer makes sense. */
  past: boolean;
  /** The repeating schedule this session belongs to, if any. */
  series?: { id: string; interval_weeks: number };
  canStopSeries?: boolean;
}) {
  const mine = answers.get(userId);
  const by = (a: Rsvp | undefined) => members.filter((m) => answers.get(m.id) === a).map((m) => m.name);
  const groups = [
    { label: "Going", names: by("yes"), className: "text-emerald-800" },
    { label: "Maybe", names: by("maybe"), className: "text-amber-800" },
    { label: "Can't", names: by("no"), className: "text-red-800" },
    { label: "No answer", names: by(undefined), className: "text-stone-500" },
  ].filter((g) => g.names.length > 0);

  return (
    <li id={`session-${s.id}`} className="scroll-mt-6 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          <span className="font-medium">{s.title}</span>
          <span className="ml-2 text-stone-600">{formatRangeInZone(new Date(s.starts_at), s.duration_minutes, timezone, hour12)}</span>
          {series && <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">🔁 {repeatLabel(series.interval_weeks)}</span>}
        </span>
        <span className="flex gap-3">
          {canManage && (
            <form action={cancelSession}>
              <input type="hidden" name="group_id" value={groupId} />
              <input type="hidden" name="session_id" value={s.id} />
              <button className="text-xs text-red-700 underline">{series ? "Skip this one" : "Cancel"}</button>
            </form>
          )}
          {series && canStopSeries && (
            <form action={stopSeries}>
              <input type="hidden" name="group_id" value={groupId} />
              <input type="hidden" name="series_id" value={series.id} />
              <button className="text-xs text-red-700 underline">Stop repeating</button>
            </form>
          )}
        </span>
      </div>

      {s.notes && <p className="mt-1 whitespace-pre-wrap text-stone-700">📝 {s.notes}</p>}

      <p className="mt-1 text-xs">
        {groups.map((g, i) => (
          <span key={g.label} className={g.className}>
            {i > 0 && <span className="text-stone-400"> · </span>}
            {g.label}: {g.names.join(", ")}
          </span>
        ))}
      </p>

      {!past && (
        <form action={setRsvp} className="mt-2 flex flex-wrap gap-2" aria-label={`Are you coming to ${s.title}?`}>
          <input type="hidden" name="group_id" value={groupId} />
          <input type="hidden" name="session_id" value={s.id} />
          {CHOICES.map((c) => (
            <button
              key={c.answer}
              name="answer"
              value={c.answer}
              aria-pressed={mine === c.answer}
              title={mine === c.answer ? "Click again to take back your answer" : undefined}
              className={`rounded-full border px-3 py-1 text-xs ${mine === c.answer ? c.on : "border-stone-300 text-stone-700 hover:bg-stone-100"}`}
            >
              {c.label}
            </button>
          ))}
        </form>
      )}

      {canManage && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-stone-600 underline">Edit</summary>
          <form action={updateSession} className="mt-3 grid w-full gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <input type="hidden" name="group_id" value={groupId} />
            <input type="hidden" name="session_id" value={s.id} />
            <div>
              <label htmlFor={`e_title_${s.id}`} className={label}>Title</label>
              <input id={`e_title_${s.id}`} name="title" required maxLength={120} defaultValue={s.title} className={input} />
            </div>
            <div>
              <label htmlFor={`e_start_${s.id}`} className={label}>Starts (your time)</label>
              <input
                id={`e_start_${s.id}`}
                name="starts_at"
                type="datetime-local"
                required
                defaultValue={toLocalInputValue(new Date(s.starts_at), timezone)}
                className={input}
              />
            </div>
            <div className="w-24">
              <label htmlFor={`e_hours_${s.id}`} className={label}>Hours</label>
              <input
                id={`e_hours_${s.id}`}
                name="duration_hours"
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                defaultValue={s.duration_minutes / 60}
                className={input}
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor={`e_notes_${s.id}`} className={label}>Note (optional)</label>
              <textarea id={`e_notes_${s.id}`} name="notes" rows={2} maxLength={2000} defaultValue={s.notes ?? ""} className={input} />
            </div>
            {series && canStopSeries && (
              <fieldset className="sm:col-span-3">
                <legend className={label}>Change</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="scope" value="one" defaultChecked /> Just this session
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="scope" value="series" /> This and every later one in the series
                  </label>
                </div>
                <p className="mt-1 text-xs text-stone-500">
                  For the whole series, a new time or day moves every later session the same way, and sessions
                  added later will match. Skipped weeks stay skipped.
                </p>
              </fieldset>
            )}
            <div className="sm:col-span-3">
              <button className={secondaryButton}>Save changes</button>
              <p className="mt-1 text-xs text-stone-500">
                Changing the time sends a fresh reminder and clears everyone&apos;s answers so they can say again.
                {series && !canStopSeries && " This changes only this one, not the rest of the series."}
              </p>
            </div>
          </form>
        </details>
      )}
    </li>
  );
}
