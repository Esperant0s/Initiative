import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-24">
      <h1 className="mb-4 text-4xl font-semibold tracking-tight">Find a time that works for the whole party.</h1>
      <p className="mb-8 text-lg text-stone-600">
        Share your availability, vote on dates and see every time in your own time zone. Built for D&amp;D
        groups, handy for any plan with friends.
      </p>
      <div className="flex gap-3">
        <Link href="/login?mode=signup" className="rounded-md bg-stone-900 px-5 py-2.5 font-medium text-white hover:bg-stone-700">
          Create an account
        </Link>
        <Link href="/login" className="rounded-md border border-stone-300 px-5 py-2.5 font-medium hover:bg-stone-100">
          Log in
        </Link>
      </div>
    </main>
  );
}
