import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { str } from "@/lib/session";
import { card, errorBox, primaryButton, secondaryButton } from "@/lib/ui";
import { joinGroup } from "../../groups/actions";

export default function JoinPage(props: PageProps<"/join/[code]">) {
  return (
    <Suspense>
      <JoinContent {...props} />
    </Suspense>
  );
}

async function JoinContent({ params, searchParams }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const error = str((await searchParams).error);
  const supabase = await createClient();

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims.sub) {
    // Sign up or log in first, then come straight back here.
    redirect(`/login?mode=signup&next=${encodeURIComponent(`/join/${code}`)}`);
  }

  const { data } = await supabase.rpc("group_for_invite", { code });
  const group = data?.[0];

  return (
    <main className="mx-auto w-full max-w-md px-6 py-16">
      <div className={card}>
        {error && <p role="alert" className={errorBox}>{error}</p>}
        {!group ? (
          <>
            <h1 className="mb-2 text-xl font-semibold">Invite link not found</h1>
            <p className="mb-6 text-sm text-stone-600">
              It may have been reset by the group owner. Ask them for a new link.
            </p>
            <Link href="/dashboard" className={secondaryButton}>Go to your dashboard</Link>
          </>
        ) : group.already_member ? (
          <>
            <h1 className="mb-6 text-xl font-semibold">You&apos;re already in {group.name}</h1>
            <Link href={`/groups/${group.id}`} className={primaryButton}>Open the group</Link>
          </>
        ) : (
          <>
            <p className="mb-1 text-sm text-stone-500">You&apos;ve been invited to join</p>
            <h1 className="mb-2 text-2xl font-semibold">{group.name}</h1>
            <p className="mb-6 text-sm text-stone-600">
              {group.member_count} {group.member_count === 1 ? "member" : "members"} so far
            </p>
            <form action={joinGroup}>
              <input type="hidden" name="code" value={code} />
              <button className={primaryButton}>Join group</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
