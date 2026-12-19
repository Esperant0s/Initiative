import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser, str } from "@/lib/session";
import { errorBox, input, label, primaryButton } from "@/lib/ui";
import { updatePassword } from "../login/actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <Suspense>
      <ResetContent {...props} />
    </Suspense>
  );
}

async function ResetContent({ searchParams }: Pick<PageProps<"/reset-password">, "searchParams">) {
  // The reset link signs the person in, so this page needs a session.
  await requireUser("/reset-password");
  const error = str((await searchParams).error);

  return (
    <main className="mx-auto w-full max-w-sm px-6 py-16">
      <h1 className="mb-6 text-2xl font-semibold">Choose a new password</h1>
      {error && <p role="alert" className={errorBox}>{error}</p>}
      <form action={updatePassword} className="space-y-4">
        <div>
          <label htmlFor="password" className={label}>New password</label>
          <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
        </div>
        <div>
          <label htmlFor="confirm" className={label}>Type it again</label>
          <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className={input} />
        </div>
        <button type="submit" className={`${primaryButton} w-full`}>Save password</button>
      </form>
    </main>
  );
}
