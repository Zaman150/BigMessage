# BigMouth Team Chat

Internal team messaging for the BigMouth CRM: Slack-style chat where every deal, contact and company gets its own room.

Built with **Next.js 16** (App Router), **React 19**, **TypeScript**, **Drizzle ORM** on **SQLite/libSQL**, and **Server-Sent Events** for live updates.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3100 and pick a teammate to sign in as. To see live delivery, sign in as someone else in a second browser or a private window.

`npm run dev` creates `data/bigmouth.db` and loads sample data the first time. To start over: `npm run db:reset`.

Copy `.env.example` to `.env.local` to change the database URL, the session secret or the automation key.

## Features

| Area | What works |
|---|---|
| Chats | Public/private channels, DMs, group DMs, **record rooms** (one per deal / contact / company) |
| Messages | Threads, @mentions, reactions, edit (↑ to edit your last message), delete with undo, save |
| Files | Attachments and **voice notes** (browser mic), stored on disk and only served to people who can see them |
| CRM links | `#Northwind` turns into a record link plus a card. The record snapshot sits in the side panel, and deal stage can be changed there |
| Message → work | Create task · Log to record timeline · Remind me, from any message |
| Slash commands | `/task`, `/note`, `/handoff @name`, `/ask`, `/remind` |
| Automations | Deal marked **Won** posts to `#wins`. Any workflow can post with `POST /api/automations/post` |
| AI | Catch-up of what you missed on opening a chat, **Summarize**, and `/ask` |
| Live | New messages, typing, unread and mention badges, and online status all update live |
| Search | Across every chat you can see, including thread replies |
| Internal only | Separate from customer conversations, and the composer always says so |

## How it's put together

```
src/
  app/
    page.tsx                 sign-in or the chat app
    api/
      bootstrap              me, users, records, chats with unread/mention counts
      stream                 Server-Sent Events (live updates)
      channels               create channel / open DM
      channels/[id]/messages GET (with ?catchup=1) · POST (text, files, slash commands)
      channels/[id]/read     mark read
      channels/[id]/typing   typing indicator
      channels/[id]/summary  AI summary
      messages/[id]          edit · delete · restore
      messages/[id]/replies  thread
      messages/[id]/reactions
      messages/[id]/actions  task · log · remind · save
      records/[id]           change deal stage (+ #wins post on Won)
      search, saved, uploads, files/[id], session
      automations/post       workflow "Post to team chat" step
  components/                ChatApp, Sidebar, MessageItem, Composer, SidePanel, Modals, Login
  db/                        schema.ts, seed.ts, migrate.ts
  lib/                       queries (access rules), commands, ai, events (pub/sub), session
drizzle/                     SQL migrations (npm run db:generate after editing schema.ts)
```

**Access rule:** you can see a chat if you're a member, or if it's a public channel. Record-room membership should mirror who can see that record in the CRM. Every API route checks this, and so does the live stream before it sends you an event.

### Post from a CRM workflow

```bash
curl -X POST http://localhost:3100/api/automations/post \
  -H 'x-automation-key: dev-automation-key' -H 'content-type: application/json' \
  -d '{"channel":"sales-floor","text":"New lead: **Initech** · assigned to Bilal Raza"}'
```

## Taking it to production

- **Sign-in:** `src/lib/session.ts` uses a demo "pick a teammate" cookie. Replace `getSessionUserId()` with the CRM's real session.
- **Users and records:** these are seeded copies. Point `users` and `records` at the CRM's own tables, or sync them.
- **Database:** set `DATABASE_URL` to a Turso/libSQL URL. To use Postgres, switch the Drizzle dialect.
- **Live updates across several servers:** `src/lib/events.ts` is in-memory. Swap it for Redis pub/sub; the interface stays the same.
- **Files:** `api/uploads` writes to `data/uploads`. Point it at S3/R2 with signed URLs.
- **AI:** `src/lib/ai.ts` is rule-based, so it runs without API keys. Replace its three functions with a model call. It already gathers the messages, record and tasks a prompt needs.
- **Search:** uses `LIKE`. Use SQLite FTS5 or OpenSearch at scale.
