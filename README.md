---
# telegram-downloader

A Node.js CLI tool that authenticates with the Telegram API and bulk-downloads videos from any channel your account belongs to. Supports resume, retry, per-file progress, and both numeric IDs and channel usernames.
---

## Features

- **One-time authentication** — prompts for phone, code, and 2FA on first run; session persisted to disk for all subsequent runs
- **Session expiry detection** — automatically re-authenticates if the saved session has expired
- **Channel discovery** — lists all channels you are a member of with their IDs and titles
- **Flexible channel input** — accepts numeric IDs (e.g. `-1002010837987`) or usernames (e.g. `@mychannel`)
- **Configurable download limit** — choose how many videos to download per run; `0` downloads all
- **Resumable downloads** — tracks the last processed message per channel; interrupted runs continue from where they left off
- **Idempotent re-runs** — already-downloaded files are skipped automatically
- **Per-file progress bar** — byte-level download progress displayed in the terminal
- **Retry queue** — failed downloads are collected and offered for retry at the end of each run
- **Run summary** — prints downloaded / skipped / failed counts and elapsed time on exit

---

## Prerequisites

- **Node.js** v18 or later
- **Telegram API credentials** — register an application at [my.telegram.org](https://my.telegram.org) to obtain an `API_ID` and `API_HASH`

---

## Installation

```bash
git clone https://github.com/your-username/telegram-downloader.git
cd telegram-downloader
npm install

---
Configuration

Create a .env file in the project root:

API_ID=your_api_id
API_HASH=your_api_hash

┌──────────────┬──────────┬───────────┬─────────────────────────────────────┐
│   Variable   │ Required │  Default  │             Description             │
├──────────────┼──────
│ API_HASH     │ Yes      │ —         │ App hash from my.telegram.org       │
├──────────────┼──────────┼───────────┼─────────────────────────────────────┤
│ DOWNLOAD_DIR │ No       │ downloads │ Root directory for downloaded files │
└──────────────┴──────────┴───────────┴─────────────────────────────────────┘

▎ Never commit .env or session.txt to version control.

---
Usage

npm start

On first run the app w
Files are named by Telegram message ID to guarantee uniqueness within a channel.

---
License

Apache-2.0 (LICENSE)
```