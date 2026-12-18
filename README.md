# Party Scheduler

A shared scheduler for D&D groups (and any other plans with friends): accounts,
shareable group links, weekly availability, date polls, reminders, all shown in
each person's own time zone.

Built with Next.js (TypeScript) and Supabase, and designed to run on free tiers.

## Roadmap

1. **Foundation** (done): accounts, profiles with time zones, free hosting setup.
2. **Core scheduling** (done): groups with invite links, weekly availability overlap, date polls.
3. **Reminders**: Discord webhooks and email.
4. **Calendar import and polish**: Google Calendar / `.ics` import, non-D&D wording.

## Run it locally

You need Node.js 20.9 or newer and a free Supabase account.

1. **Create a Supabase project** at [supabase.com](https://supabase.com) (the Free plan is enough).
2. **Create the database tables.** In the Supabase dashboard open *SQL Editor*, and run each
   file in `supabase/migrations/` in order (`0001_…`, then `0002_…`). When a new step adds a
   file, run just that one.
3. **Point the confirmation email at the app.** In *Authentication > Emails > Confirm signup*,
   change the link to:
   ```
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email
   ```
   and in *Authentication > URL Configuration* set *Site URL* to `http://localhost:3000`
   (later, your Vercel URL) and add both to *Redirect URLs*.
4. **Add your keys.** Copy `.env.example` to `.env.local` and fill in the project URL and
   publishable key from the project's *Connect* dialog (or *Project Settings > API Keys*).
5. **Start it:**
   ```bash
   npm install
   npm run dev
   ```
   Open http://localhost:3000, create an account, confirm it from your email, and you'll land
   on the dashboard.

## Using it

- **Create a group** on the dashboard, then copy its invite link and send it to your players.
  The link takes them through sign-up and straight into the group. The owner can make a new
  link at any time, which stops the old one working.
- **Set your weekly availability** once (click or drag on the grid). Every group you're in
  uses it.
- **The group page** shows a heatmap of when people are free, in your own time zone, plus a
  list of the best times that week. Use the arrows to look at other weeks.
- **Date polls**: propose up to six start times; everyone answers Yes / If needed / No.
  The leading option is highlighted, and the poll shows who hasn't voted yet.

## Deploy for free

1. Push this repo to GitHub.
2. At [vercel.com](https://vercel.com), sign in with GitHub on the free **Hobby** plan and
   import the repo. Add the same three environment variables (set `NEXT_PUBLIC_SITE_URL` to
   your `https://….vercel.app` address).
3. Add that Vercel address to Supabase's *Site URL* and *Redirect URLs* (step 3 above).

Things to know about the free tiers:

- Supabase pauses a free project after about a week with no activity. A weekly game keeps it
  awake; if it does pause, you can restore it from the dashboard. Step 3 adds a scheduled job
  that also keeps it active.
- Supabase's built-in email sender only sends a few emails an hour and is meant for testing.
  That's fine for six people; step 3 sets up a proper free email service for reminders.

## How time zones work

Poll times are stored in UTC. Each profile stores an IANA time zone name (like
`America/New_York`), filled in from the browser at sign-up.

Weekly availability is stored in each person's *own* time zone ("Tuesdays from 19:00"),
because a weekly habit follows local time through daylight saving changes. The group heatmap
converts everyone's weekly slots to real moments for the week you're looking at, then shows
them in your zone. The logic lives in `src/lib/tz.ts` and is covered by `npm test`.

## Project layout

```
src/
  app/                 pages and server actions (Next.js App Router)
    login/             log in / sign up
    auth/confirm/      handles the link in the confirmation email
    dashboard/         signed-in home: groups, availability summary, profile
    availability/      weekly availability editor
    groups/[id]/       group page: invite link, heatmap, polls, members
    groups/[id]/polls/ a date poll and its votes
    join/[code]/       where invite links land
  components/          shared UI
  lib/supabase/        Supabase clients for browser, server and proxy
  proxy.ts             refreshes the login session and guards signed-in pages
  lib/tz.ts            time zone and availability math (tested)
supabase/migrations/   SQL to run in Supabase, in order (includes access rules)
```
