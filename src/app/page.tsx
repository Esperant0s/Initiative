import Link from "next/link";

const FEATURES = [
  ["Everyone's time zone, handled", "Times always show in your own zone, wherever your group lives."],
  ["See when people are free", "Mark your usual week once, add your calendar, and see the overlap."],
  ["Vote on dates", "Propose a few times, let everyone answer, schedule the winner."],
  ["Never miss a session", "Reminders by Discord and email, plus a feed for your own calendar."],
] as const;

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-24">
      <h1 className="mb-4 text-4xl font-semibold tracking-tight">Find a time that works for the whole group.</h1>
      <p className="mb-8 text-lg text-stone-600">
        A shared scheduler for D&amp;D campaigns, game nights, book clubs, trips and anything else you plan with
        friends.
      </p>
      <div className="mb-12 flex gap-3">
        <Link href="/login?mode=signup" className="rounded-md bg-stone-900 px-5 py-2.5 font-medium text-white hover:bg-stone-700">
          Create an account
        </Link>
        <Link href="/login" className="rounded-md border border-stone-300 px-5 py-2.5 font-medium hover:bg-stone-100">
          Log in
        </Link>
      </div>
      <ul className="grid gap-6 sm:grid-cols-2">
        {FEATURES.map(([title, body]) => (
          <li key={title}>
            <p className="font-medium">{title}</p>
            <p className="text-sm text-stone-600">{body}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
