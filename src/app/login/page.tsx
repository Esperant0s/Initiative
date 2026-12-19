import { Suspense } from "react";
import Link from "next/link";
import { TimezoneField } from "@/components/timezone-field";
import { safeNext } from "@/lib/safe-next";
import { allTimezones } from "@/lib/timezones";
import { logIn, requestPasswordReset, signUp } from "./actions";

const input = "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-stone-900";
const label = "block text-sm font-medium text-stone-700 mb-1";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  // Reads cookies and the URL, so it renders per request inside a Suspense boundary.
  return (
    <Suspense>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const mode = params.mode === "signup" ? "signup" : params.mode === "forgot" ? "forgot" : "login";
  const error = typeof params.error === "string" ? params.error : undefined;
  const message = typeof params.message === "string" ? params.message : undefined;
  const next = safeNext(params.next);
  const otherHref = `/login?${new URLSearchParams({ mode: mode === "login" ? "signup" : "login", next })}`;

  if (mode === "forgot") {
    return (
      <main className="mx-auto w-full max-w-sm px-6 py-16">
        <h1 className="mb-2 text-2xl font-semibold">Reset your password</h1>
        <p className="mb-6 text-sm text-stone-600">We&apos;ll email you a link to choose a new one.</p>
        {error && <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <form action={requestPasswordReset} className="space-y-4">
          <div>
            <label htmlFor="email" className={label}>Email</label>
            <input id="email" name="email" type="email" required autoComplete="email" className={input} />
          </div>
          <button type="submit" className="w-full rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">
            Send reset link
          </button>
        </form>
        <p className="mt-6 text-sm text-stone-600">
          Remembered it?{" "}
          <Link href={`/login?${new URLSearchParams({ next })}`} className="font-medium text-stone-900 underline">Log in</Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-sm px-6 py-16">
      <h1 className="mb-6 text-2xl font-semibold">
        {mode === "login" ? "Log in" : "Create an account"}
      </h1>

      {error && <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      <form action={mode === "login" ? logIn : signUp} className="space-y-4">
        <input type="hidden" name="next" value={next} />

        {mode === "signup" && (
          <div>
            <label htmlFor="display_name" className={label}>Display name</label>
            <input id="display_name" name="display_name" required maxLength={50} className={input} />
          </div>
        )}

        <div>
          <label htmlFor="email" className={label}>Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" className={input} />
        </div>

        <div>
          <label htmlFor="password" className={label}>Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={mode === "signup" ? 8 : undefined}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className={input}
          />
          {mode === "login" && (
            <Link href="/login?mode=forgot" className="mt-1 inline-block text-xs text-stone-500 underline">
              Forgot your password?
            </Link>
          )}
        </div>

        {mode === "signup" && (
          <div>
            <label className={label}>Your time zone</label>
            <TimezoneField name="timezone" zones={allTimezones()} />
            <p className="mt-1 text-xs text-stone-500">Detected from your browser. You can change it later.</p>
          </div>
        )}

        <button type="submit" className="w-full rounded-md bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">
          {mode === "login" ? "Log in" : "Sign up"}
        </button>
      </form>

      <p className="mt-6 text-sm text-stone-600">
        {mode === "login" ? "New here? " : "Already have an account? "}
        <Link href={otherHref} className="font-medium text-stone-900 underline">
          {mode === "login" ? "Create an account" : "Log in"}
        </Link>
      </p>
    </main>
  );
}
