# Initiative

A shared scheduler for D&D groups (and any other plans with friends): accounts,
shareable group links, weekly availability, date polls, reminders, all shown in
each person's own time zone.

Built with Next.js (TypeScript) and Supabase, and designed to run on free tiers.

## Roadmap

1. **Foundation** (done): accounts, profiles with time zones, free hosting setup.
2. **Core scheduling** (done): groups with invite links, weekly availability overlap, date polls.
3. **Reminders** (done): scheduled sessions, Discord webhooks and email.
4. **Calendar import and polish** (done): busy times from Google/Apple/Outlook, a feed of your sessions, general wording.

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
- **Sessions**: on a poll, the creator or group owner can click *Schedule this time*, which
  adds it to the group's upcoming sessions and closes the poll. You can also add a session
  by hand on the group page.
- **Reminders**: before each session, every member gets an email in their own time zone
  (they can turn this off on the dashboard), and the group's Discord channel gets a message.
  Set the Discord webhook and how many hours ahead under *Reminder settings* on the group page
  (owner only). Reminders need the one-time setup below.
- **Calendars** (dashboard): paste your calendar's private link (Google's *Secret address in
  iCal format*, an iCloud public calendar link, or Outlook's published ICS link) and its
  events count as busy on the heatmap. Only start and end times are stored, never titles.
  All-day events and events marked "free" are ignored. Calendars refresh every 6 hours
  through the reminder job, or right away with *Sync now*.
  The dashboard also gives you a private feed link of every session in your groups: subscribe
  to it in Google, Apple or Outlook calendar and sessions appear there automatically.

## Turn on reminders

Reminders are sent by `/api/reminders`. Supabase's built-in scheduler calls it every 10
minutes. Vercel's free plan only allows one scheduled job a day, which is too coarse, so we
use Supabase's instead. Both are free.

1. **Add the server settings** to Vercel (Project > Settings > Environment Variables) and to
   `.env.local`, then redeploy:
   - `SUPABASE_SECRET_KEY`: Supabase > Project Settings > API Keys > *Secret keys*.
   - `CRON_SECRET`: any long random string (for example from a password manager).
   - Email (optional): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`.
     The easiest free option is a Gmail account with 2-step verification turned on and an
     [app password](https://myaccount.google.com/apppasswords): host `smtp.gmail.com`,
     port `465`, user your Gmail address, password the 16-letter app password. Gmail
     allows a few hundred emails a day, far more than a weekly game needs. Any other SMTP
     service (Brevo, Resend, and so on) works too. Leave `SMTP_HOST` empty to skip email.
2. **Run** `supabase/migrations/0003_sessions_reminders.sql` and then
   `0004_calendars.sql` in the SQL Editor, followed by every later file in that folder
   (`0005_…`, `0006_…`, …) in number order.
3. **Turn on the scheduler.** In Supabase go to *Database > Extensions* and enable
   `pg_cron` and `pg_net`. Then run this in the SQL Editor, with your site's address and
   your `CRON_SECRET` filled in:
   ```sql
   select cron.schedule(
     'send-reminders',
     '*/10 * * * *',
     $$
     select net.http_post(
       url := 'https://YOUR-SITE.vercel.app/api/reminders',
       headers := jsonb_build_object(
         'Authorization', 'Bearer YOUR_CRON_SECRET',
         'Content-Type', 'application/json'
       ),
       body := '{}'::jsonb,
       timeout_milliseconds := 10000
     );
     $$
   );

   -- Keep the scheduler's history table small.
   select cron.schedule('trim-cron-history', '0 4 * * *',
     $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
   ```
   To change the URL or secret later, run `select cron.unschedule('send-reminders');` and
   schedule it again.
4. **Check it works:** on your group page, save a Discord webhook and press *Send a test
   message*. Then schedule a session for an hour from now: within 10 minutes you'll get the
   reminder. Supabase lists each run on its *Cron* page.

Each session is reminded once. Moving a session to a new time sends a fresh reminder. If
every delivery fails (for example, Discord is down), the next run tries again.

## Send sign-up and password emails as Initiative

Out of the box, Supabase sends the "confirm your email" and "reset your password"
emails from its own address, with a plain template, and the link only works in the
browser where you asked for it. To send them from your own address with Initiative's
look (and links that work on any device):

1. **Use your own email account.** In Supabase go to *Authentication > Emails > SMTP
   Settings* and turn on custom SMTP. Use the same Gmail details as the reminders above
   (host `smtp.gmail.com`, port `465`, your Gmail address, the 16-letter app password),
   with sender name `Initiative`.
2. **Check the redirect list.** Under *Authentication > URL Configuration*, the Site URL
   should be your site's address and *Redirect URLs* should include
   `https://your-site.vercel.app/**`. The links in the new emails go through it.
3. **Paste the templates.** Under *Authentication > Emails > Templates*:
   - *Confirm signup*: subject `Confirm your Initiative account`, body from
     `supabase/email-templates/confirm-signup.html`.
   - *Reset password*: subject `Reset your Initiative password`, body from
     `supabase/email-templates/reset-password.html`.
4. Sign up with a spare email address, or use "Forgot your password?", to check they arrive.

## Deploy for free

1. Push this repo to GitHub.
2. At [vercel.com](https://vercel.com), sign in with GitHub on the free **Hobby** plan and
   import the repo. Add the same three environment variables (set `NEXT_PUBLIC_SITE_URL` to
   your `https://….vercel.app` address).
3. Add that Vercel address to Supabase's *Site URL* and *Redirect URLs* (step 3 above).

Things to know about the free tiers:

- Supabase pauses a free project after about a week with no activity. A weekly game keeps it
  awake, and the reminder job calls the database every 10 minutes, which should count as
  activity too. If it does pause, you can restore it from the Supabase dashboard.
- Supabase's built-in email sender (used for sign-up confirmations) only sends a few emails an
  hour and is meant for testing. That's fine for six people. Reminder emails use your own SMTP
  account instead (see *Turn on reminders*).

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
    api/reminders/     reminder + calendar refresh job, called by the database's scheduler
    api/calendar/      private .ics feed of your sessions
  components/          shared UI
  lib/supabase/        Supabase clients for browser, server and proxy
  proxy.ts             refreshes the login session and guards signed-in pages
  lib/tz.ts            time zone and availability math (tested)
  lib/reminders.ts     Discord and email reminder messages (tested)
  lib/ical-busy.ts     reads busy times from imported calendars (tested)
  lib/ics-export.ts    writes the sessions feed (tested)
  lib/safe-fetch.ts    downloads calendar links, refusing private-network addresses (tested)
supabase/migrations/   SQL to run in Supabase, in order (includes access rules)
```
