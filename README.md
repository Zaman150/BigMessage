# BigMouth Team Chat

Internal team messaging for the BigMouth CRM: Slack-style chat, with an optional room for any deal or contact.

Built with **Next.js 16** (App Router), **React 19**, **TypeScript**, **Drizzle ORM** on **SQLite/libSQL**, and **Server-Sent Events** for live updates.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3100 and pick a teammate to sign in as. To see live delivery and calls, open http://127.0.0.1:3100 in another tab and sign in as someone else (it keeps its own sign-in), or use a private window.

Ayesha is an **admin** and Bilal is a **manager**, so they can open the message audit log. Everyone else is a member.

`npm run dev` creates `data/bigmouth.db` and loads sample data the first time. To start over: `npm run db:reset`.

Copy `.env.example` to `.env.local` to change the database URL, the session secret or the automation key.

## Features

| Area | What works |
|---|---|
| Chats | Public/private channels, DMs, group DMs, and **deal and contact rooms**, grouped in the sidebar under Deals and Contacts |
| Deal & contact rooms | Rooms are not made automatically. The room button next to a deal or contact starts one (or opens/joins it) with the record's **owner and followers**. Following a record adds you to its room; unfollowing removes you. Messaging the team from a contact card with `@name` tags posts into the room and makes those people followers. A contact can have several deals, each with its own optional room |
| Calls | **Audio and video calls** in any chat, with mute, camera on/off, screen share and a speaking indicator. DMs and groups ring the other people. The chat shows a live card with a Join button, then a summary (length, who joined) |
| Audit trail | Every edit, delete and restore is recorded with the text before and after. Admins and managers get a **Message audit log** (filters, word-level diff, restore, CSV export) and can see any message's edit history. They can also remove other people's messages |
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
      messages/[id]          edit · delete · restore (all logged)
      messages/[id]/history  edit history of one message
      audit                  audit log, ?format=csv to export
      channels/[id]/calls    start a call
      calls/[id]/…           join · leave · heartbeat · signal (WebRTC handshake)
      messages/[id]/replies  thread
      messages/[id]/reactions
      messages/[id]/actions  task · log · remind · save
      records/[id]           change deal stage (+ #wins post on Won)
      records/[id]/room      open a deal or contact room (find or create), optional message with @tags
      records/[id]/followers follow / unfollow a record (syncs room membership)
      search, saved, uploads, files/[id], session
      automations/post       workflow "Post to team chat" step
  components/                ChatApp, Sidebar, MessageItem, Composer, SidePanel, Modals, Login
  db/                        schema.ts, seed.ts, migrate.ts
  lib/                       queries (access rules), commands, ai, events (pub/sub), session, calls, audit
drizzle/                     SQL migrations (npm run db:generate after editing schema.ts)
```

**Access rule:** you can see a chat if you're a member, or if it's a public channel. A deal or contact room's members are the record's owner and followers. Every API route checks this, and so does the live stream before it sends you an event.

**Roles:** `users.access` is `admin`, `manager` or `member`. Members edit and delete their own messages. Managers can also remove anyone's message in chats they can open, and read the audit log for those chats. Admins can do that everywhere, including private chats and DMs they aren't in. Audit rows (`message_events`) are only ever inserted, never changed.

**Calls:** audio and video go straight between browsers over WebRTC; the server only tracks who is in each call and relays the connection handshake over the live stream. Each person connects to every other person, which works well for up to about 6 people.

### Post from a CRM workflow

```bash
curl -X POST http://localhost:3100/api/automations/post \
  -H 'x-automation-key: dev-automation-key' -H 'content-type: application/json' \
  -d '{"channel":"sales-floor","text":"New lead: **Initech** · assigned to Bilal Raza"}'
```

## Taking it to production

- **Sign-in:** `src/lib/session.ts` uses a demo "pick a teammate" cookie. Replace `getSessionUserId()` with the CRM's real session.
- **Users and records:** these are seeded copies. Point `users`, `records` and `record_followers` at the CRM's own tables (owner = primary assignee, followers = GHL-style followers), or sync them.
- **Room button in the CRM:** put a room icon next to deals and contacts in the CRM's own lists and record pages that calls `POST /api/records/:id/room` and then opens Team Chat on the returned room id. The CRM's follower changes should call `POST /api/records/:id/followers`.
- **Database:** set `DATABASE_URL` to a Turso/libSQL URL. To use Postgres, switch the Drizzle dialect.
- **Live updates across several servers:** `src/lib/events.ts` is in-memory. Swap it for Redis pub/sub; the interface stays the same.
- **Files:** `api/uploads` writes to `data/uploads`. Point it at S3/R2 with signed URLs.
- **AI:** `src/lib/ai.ts` is rule-based, so it runs without API keys. Replace its three functions with a model call. It already gathers the messages, record and tasks a prompt needs.
- **Search:** uses `LIKE`. Use SQLite FTS5 or OpenSearch at scale.
- **Calls:** add a TURN server (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`) so people behind strict office firewalls can connect. Without one, roughly 1 in 10 connections fail. For calls bigger than ~6 people or recording, move media to an SFU such as LiveKit; the call tables and UI stay the same.
- **Roles:** point `users.access` at the CRM's own roles.
