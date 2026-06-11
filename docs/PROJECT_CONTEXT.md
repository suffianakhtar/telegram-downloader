# telegram-downloader — Project Context

> **Source of truth** for the project's current state, architecture, and roadmap.  
> Last updated: 2026-06-05

---

## Table of Contents

1. [Overview](#1-overview)
2. [Quick Start](#2-quick-start)
3. [Project Structure](#3-project-structure)
4. [Architecture](#4-architecture)
5. [Source Files Reference](#5-source-files-reference)
6. [Configuration & Persistence](#6-configuration--persistence)
7. [Dependencies](#7-dependencies)
8. [Known Limitations](#8-known-limitations)
9. [Future Roadmap](#9-future-roadmap)

---

## 1. Overview

**telegram-downloader** is a command-line tool that authenticates with the Telegram API and bulk-downloads videos from any channel the authenticated account belongs to.

| Property  | Value                          |
|-----------|-------------------------------|
| Version   | 1.0.0                         |
| Author    | Mofassa                       |
| License   | Apache-2.0                    |
| Language  | TypeScript (ESM, ES2024)      |
| Runtime   | Node.js                       |
| Executor  | `tsx` (no compile step)       |

### Core capabilities

- **One-time authentication** — phone + verification code + optional 2FA; session token persisted to disk so subsequent runs need no re-auth.
- **Channel discovery** — lists every channel the account is a member of with its numeric ID.
- **Resumable video download** — tracks progress per channel; interrupted runs continue from exactly the last processed message.
- **Idempotent re-runs** — already-downloaded files are skipped; partial files are deleted on error.
- **Configurable output directory** — defaults to `downloads/`, overridable via `DOWNLOAD_DIR`.

---

## 2. Quick Start

### Prerequisites

1. A Telegram account.
2. Telegram API credentials — register an app at <https://my.telegram.org> to get `API_ID` and `API_HASH`.
3. Node.js installed.

### Setup

```bash
# Install dependencies
npm install

# Authenticate once — prompts for phone, code, and 2FA password if enabled
npm run login

# List channels and their numeric IDs
npm run channels

# Download videos — prompts for the channel ID shown above
npm run download
```

To resume an interrupted download, simply re-run `npm run download` with the same channel ID.

---

## 3. Project Structure

```
telegram-downloader/
│
├── src/
│   ├── lib/
│   │   └── telegram-client.ts      # Shared client factory
│   ├── login.ts                    # Script 1 — authenticate
│   ├── list-channels.ts            # Script 2 — list channels
│   └── download-videos.ts          # Script 3 — download videos
│
├── docs/
│   └── PROJECT_CONTEXT.md          # ← you are here
│
├── downloads/                      # Created at runtime
│   └── {channelName}/
│       ├── state.json              # Resume pointer
│       └── {messageId}.mp4        # Downloaded files
│
├── dist/                           # tsc output (not used at runtime)
├── .env                            # API credentials (not committed)
├── session.txt                     # Session token (not committed)
├── package.json
├── package-lock.json
└── tsconfig.json
```

---

## 4. Architecture

### Data flow

```
┌─────────────┐     once      ┌──────────────┐
│  login.ts   │ ────────────► │  session.txt │
└─────────────┘               └──────────────┘
                                      │
                    ┌─────────────────┘  reads session
                    ▼
         ┌─────────────────────┐
         │  telegram-client.ts │  createTelegramClient()
         │  (shared factory)   │  connects to Telegram
         └──────────┬──────────┘
                    │
          ┌─────────┴──────────┐
          ▼                    ▼
 ┌──────────────────┐  ┌───────────────────┐
 │ list-channels.ts │  │ download-videos.ts│
 │ getDialogs()     │  │ iterMessages()    │
 │ → prints IDs     │  │ → downloads .mp4  │
 └──────────────────┘  └────────┬──────────┘
                                │
                    ┌───────────┴────────────┐
                    ▼                        ▼
           downloads/{name}/        downloads/{name}/
             state.json               {id}.mp4 files
```

### Design decisions

| Decision | Rationale |
|----------|-----------|
| State saved after every **non-video** message | Non-video messages advance the cursor immediately; video message IDs advance via the next non-video message. Still crash-safe — `existsSync` check prevents re-downloading completed files |
| File-existence check before download | Makes re-runs fully idempotent |
| `reverse: true` + `minId` | Oldest-first order; `minId` lets the Telegram API skip old messages server-side |
| Partial file deleted on error | Prevents a truncated file from being treated as complete on the next run |
| Shared `createTelegramClient()` | Single connection-setup path; entry scripts stay thin |

---

## 5. Source Files Reference

### `src/lib/telegram-client.ts`

Exports one async function consumed by all three entry scripts.

```
createTelegramClient()
  reads   → session.txt  (as StringSession)
  reads   → process.env.API_ID, API_HASH
  throws  → Error if either credential is missing
  creates → TelegramClient (connectionRetries: 5)
  calls   → client.connect()
  returns → connected TelegramClient
```

---

### `src/login.ts`

One-time setup. Not imported by other scripts.

```
reads   → API_ID, API_HASH from env (throws if missing)
creates → TelegramClient with empty StringSession
calls   → client.start() with interactive prompts:
            phoneNumber → input()    "Phone Number:"
            phoneCode   → input()    "Telegram Code:"
            password    → password() "2FA Password:"
writes  → session.txt  (serialized StringSession)
exits   → process.exit(0)
```

---

### `src/list-channels.ts`

Read-only utility. Output is the channel IDs needed for the download script.

```
calls   → createTelegramClient()
calls   → client.getDialogs()
filters → dialog.isChannel === true
prints  → "{id} — {title}" per channel
calls   → client.disconnect()
exits   → process.exit(0)   ← required to kill gramjs _updateLoop
```

---

### `src/download-videos.ts`

Core download loop. All resume and skip logic lives here.

```
reads   → DOWNLOAD_DIR env var (default: "downloads")
prompts → channel ID via input()
calls   → createTelegramClient()
calls   → client.getEntity(channelId) → resolves channelName
creates → downloads/{channelName}/  directory
reads   → state.json → lastMessageId (0 if absent)

for await message of client.iterMessages(channel, {
  reverse: true, limit: Infinity, minId: lastMessageId
}):
  1. if !message.video  → saveState(message.id), skip
  2. if file exists     → skip (already downloaded)
  3. start keepAlive setInterval (20s) → client.getMe() to hold connection
  4. client.downloadMedia(message, { outputFile: "{id}.mp4" })
  5. on error: delete partial file, log, continue
  6. finally: clearInterval(keepAlive)

exits   → process.exit(0)
```

Helper functions:
- **`checkState(statePath)`** — reads `state.json`, returns `lastMessageId` or `0`.
- **`saveState(messageId)`** — writes `{ lastMessageId: N }` to `state.json`.
- **`ensureDir(dir)`** — synchronous `mkdirSync({ recursive: true })`.

---

## 6. Configuration & Persistence

### Environment variables

| Variable       | Required | Default      | Description                              |
|----------------|----------|--------------|------------------------------------------|
| `API_ID`       | Yes      | —            | Numeric Telegram app ID from my.telegram.org |
| `API_HASH`     | Yes      | —            | Telegram app hash from my.telegram.org   |
| `DOWNLOAD_DIR` | No       | `downloads`  | Root directory for all downloaded files  |

`API_ID` and `API_HASH` go in `.env` at the project root and are injected by `tsx --env-file=.env`. This file must **not** be committed to version control.

### Runtime files

| File | Committed | Description |
|------|-----------|-------------|
| `session.txt` | No | Base64 StringSession token written by `login.ts`. Reused on every run to avoid re-authentication. |
| `downloads/{channelName}/state.json` | No | `{ "lastMessageId": N }` — updated after every message; `minId` is set to this on the next run so the Telegram API skips already-seen messages server-side. |
| `downloads/{channelName}/{messageId}.mp4` | No | Video files named by Telegram message ID to guarantee uniqueness per channel. |

---

## 7. Dependencies

### Production

| Package             | Version  | Purpose |
|---------------------|----------|---------|
| `telegram`          | ^2.26.22 | MTProto client (Telethon port) — handles protocol, sessions, `iterMessages`, `downloadMedia` |
| `@inquirer/prompts` | ^8.5.2   | Interactive CLI prompts (`input`, `password`) |

### Development

| Package        | Version  | Purpose |
|----------------|----------|---------|
| `typescript`   | ^6.0.3   | Compiler, strict mode |
| `tsx`          | ^4.22.4  | Direct `.ts` execution via esbuild — no separate build step |
| `@types/node`  | ^25.9.1  | Node.js type definitions |

### TypeScript config

`target: es2024` · `module: nodenext` · `moduleResolution: nodenext` · `strict: true` · `rootDir: src` · `outDir: dist` · `resolveJsonModule: true` · `types: ["node"]`

---

## 8. Known Limitations

| Limitation | Detail |
|------------|--------|
| Videos only | Only `message.video` is checked; photos, documents, and audio are skipped |
| No media filtering | No date range, keyword, or count limits |
| No progress bar | Console shows message ID only; no byte-level progress |
| Sequential downloads | One file at a time; no concurrency |
| Numeric channel ID required | User must run `npm run channels` first; no username-based lookup |
| Unsafe entity cast | `(channel as any).title` — entity type is not narrowed at compile time |
| No retry on failure | Failed messages are logged and skipped, not queued for retry |
| No session rotation | Single long-lived session; no automatic refresh or expiry handling |

---

## 9. Future Roadmap

Prioritized by value-to-effort ratio. None are committed — this section tracks intent.

### High priority

- **Progress bar** — byte-level download progress per file (e.g. `cli-progress`)
- **Concurrent downloads** — N parallel downloads with configurable concurrency (e.g. `p-limit`)
- **Retry queue** — collect failed message IDs and retry at end of run
- **Media type filter** — opt-in flag to also download photos, documents, or all media
- **Date range filter** — `--from` / `--to` flags to restrict message range

### Medium priority

- **Username lookup** — accept `@channelname` in addition to numeric ID
- **Dry run mode** — `--dry-run`: report what would be downloaded without writing files
- **Run summary** — print totals (downloaded / skipped / failed / elapsed) on exit
- **Config file** — persist preferred channel IDs and options in `.telegram-downloader.json`

### Lower priority

- **Multi-channel batch** — accept multiple channel IDs in one run
- **Watch mode** — poll a channel and download new videos as they appear
- **Custom filename template** — configurable output pattern (e.g. `{date}-{id}.mp4`)
- **Completion webhook** — post a summary to Slack or Discord on finish
- **Compiled binary** — distribute without requiring Node.js via `pkg` or `bun build --compile`

---

*Update this file when project structure, features, or roadmap changes significantly.*
