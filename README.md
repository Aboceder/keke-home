# Keke's Feeding Station

English | [简体中文](./README.zh-CN.md)

A personal baby-log web app for Keke: tracks breastfeeding, bottles, stools, sleep, and growth. It runs on the home LAN and needs no login. The original product decisions are in [requirements.md](./requirements.md); this README is the source of truth for current behavior.

## Features

- 🤱 **Breastfeeding timer**: start on the left or right side; when a session ends, the app prompts you to switch sides or finish. A side ends automatically at 30 minutes, is recorded as 30:00, and sends a Bark push. Timer state lives on the server, so locking the screen or backgrounding the page loses nothing. Only one active feeding session is allowed globally.
- 🍼 **Bottle records**: time, amount (ml), and a note; bottle type (formula / breast milk).
- 💩 **Stool records**: time, texture and color from fixed options (choosing "Other" requires a note), and a free-form note.
- 😴 **Sleep records**: one-tap sleep / wake timer or manual entry; a session is capped at 8 hours, and sessions shorter than 1 minute are discarded as accidental taps.
- 📊 **Today summary**: breastfeeding count, bottle count and total volume, total feeds, stool count, sleep time today, and awake interval.
- 🌙 **Automatic theme**: Dracula dark from 19:00 to 07:00 local time, Sage light otherwise; manual light/dark switching is remembered.
- 🔄 **Multi-device sync**: visible pages poll every 2 seconds without stacking slow requests; failures show a retry hint.
- 🔔 **Bark notifications**: automatic side end at 30 minutes, feeding interval, forgotten sleep timer, and awake interval; other reminders are suppressed during quiet hours.
- 📈 **Stats and reports**: 7 / 14 / 30-day stats (including sleep), optional Bark reports, daily and weekly summaries; report concentrated feeding times in fixed two-hour slots of Beijing time.
- 📏 **Growth records**: height and weight line charts (weight in jin, height in cm); weight can be recorded without height, and the list shows deltas from the previous entry and age in months.
- 📱 **PWA support**: installable web manifest and app icon.

## Semantics

### Breastfeeding timer

A side ends automatically once its accumulated time reaches 30 minutes. The record is capped at 30:00 and a Bark push is sent. The app then enters the "switch side / finish feeding" state, and the full side cannot be resumed. While a page is open, the 2-second polling triggers this; when no page is open, the server-side check runs every 30 seconds as a fallback.

### Sleep

A sleep session that crosses midnight (for example 22:30 → 02:15) behaves differently in the two views by design:

- **Timeline**: filed under the date sleep started; the whole interval appears only on that day, with a "crosses to xx:xx" hint.
- **Stats** (today card, stats page, daily and weekly reports): split by overlap, so each day counts only its own portion.

As a result, the sum of timeline durations for a day does not equal the stats duration for that day; the difference is the previous night's portion sliding in and the current night's portion sliding out.

Sleep and feeding timers do not block each other, so you can time both at once (feeding to sleep). Each timer type allows only one active session globally and uses the same version-based optimistic locking as the breastfeeding timer.

### Theme

The default is automatic: Dracula dark from 19:00 to 07:00 by the device's local time, Sage light otherwise. You can switch manually between light and dark, and the choice is remembered. This update resets the old manual theme preference to automatic once.

## Tech stack

- Next.js 16 + React 19 + TypeScript
- Prisma + SQLite
- daisyUI 5 + Tailwind CSS 4
- pnpm

## Quick start

```bash
pnpm install
pnpm prisma db push    # Initialize the database
pnpm build
pnpm start --hostname 0.0.0.0
```

Open `http://<server-ip>:3000` from any device on the same LAN.

All times use Beijing time (Asia/Shanghai), and records are stored in the local `prisma/dev.db` file.

Development mode uses `pnpm dev`, which also generates the Prisma Client before starting. After changing the database schema, apply the matching database upgrade and restart the dev server; hot reload does not replace the Prisma Client cached in the process.

## Configuration

Create a `.env` file in the project root. All variables are optional except `DATE_OF_BRITH` if you want age labels and age-aware reports.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATE_OF_BRITH` | Baby's birth date as `YYYY-MM-DD`; used for day age, month age, and age hints in reports. `DATE_OF_BIRTH` is also accepted as an alias | — |
| `BARK_KEYS` | Comma-separated Bark device keys; a full Bark URL is accepted and reduced to its key. Leave unset to disable push notifications | — |
| `BARK_SERVER` | Self-hosted Bark server | `https://api.day.app` |
| `BARK_GROUP` | Notification group in the iPhone Notification Center | `可可` |
| `BARK_ICON` | Notification icon URL (must be publicly reachable) | — |
| `AI_API_KEY` | API key for an OpenAI-compatible chat completion endpoint; used to write report summaries. When unset or failing, reports fall back to a template | — |
| `AI_BASE_URL` | OpenAI-compatible base URL | `https://api.deepseek.com` |
| `AI_MODEL` | Chat model name | `deepseek-chat` |

## Scheduled tasks

Background jobs start once with the server through `src/instrumentation.ts` (Node.js runtime only; disabled in the Edge runtime, and guarded against duplicate registration during dev hot reload):

- Feeding interval check every 5 minutes; alerts after 4 hours without feeding, with a 1-hour cooldown; skipped while a feeding timer is active.
- Breastfeeding auto-end check every 30 seconds.
- Daily report at 00:01 Beijing time (yesterday vs. the day before, with a full day of data).
- Weekly report on Monday at 09:00.
- Weekly weight check on Sunday at 11:00.

Quiet hours are 22:30–07:30 Beijing time: reminder-style pushes are suppressed, while daily and weekly reports (sent during the day) are unaffected.

## Upgrading an existing database

The current release (automatic theme / breastfeeding timer) has no database schema changes; restart the app and refresh open pages. The following scripts cover earlier schema additions. Before running one, stop the app and back up `prisma/dev.db`.

### Growth records

Adds the `Growth` table:

```bash
pnpm prisma db execute --file prisma/add-growth.sql --schema prisma/schema.prisma
```

### Sleep records

Adds the `Sleep` and `ActiveSleep` tables:

```bash
pnpm prisma db execute --file prisma/add-sleep.sql --schema prisma/schema.prisma
```

### Timer concurrency fix

Adds the nullable `ActiveFeeding.version` column. Existing active records are kept and receive a version on first operation; thereafter every operation must match the latest version, and stale or conflicting requests return HTTP 409:

```bash
pnpm prisma db execute --file prisma/add-active-feeding-version.sql --schema prisma/schema.prisma
```

### General notes

Upgrade scripts only touch their own tables. After running one, start the app as usual and refresh open devices. `pnpm build` generates a Prisma Client matching the current models but does not modify the database; when an update changes the schema, run the matching script first. Fresh installs can follow [Quick start](#quick-start).

## Project structure

```
prisma/
  schema.prisma            Data models: Feeding, Bottle, Stool, ActiveFeeding, Sleep, Growth, ActiveSleep
  add-*.sql                Incremental schema upgrade scripts
src/
  app/
    page.tsx               Feeding station home
    stats/page.tsx         Stats and reports
    growth/page.tsx        Growth records
    api/                   REST routes: feedings, bottles, stools, sleeps, growth, active, active-sleep, day, stats, timers
  components/              UI components: feeding station, record modals, charts, date picker, theme toggle, etc.
  lib/                     Server logic: active feeding/sleep, sleep calculations, reports, AI summary, Bark, scheduler, Prisma, time helpers
  instrumentation.ts       Registers scheduled tasks at server start
public/                    Static assets, PWA manifest, icon
```

## License

This is a private personal project; all rights reserved.
