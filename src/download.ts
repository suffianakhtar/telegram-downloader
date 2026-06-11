import fs from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { SingleBar, Presets } from "cli-progress";
import type { Api, TelegramClient } from "telegram";

import type { DownloadState } from "./types.js";
import type { Entity } from "telegram/define.js";

let client: TelegramClient;

function setClient(passedClient: TelegramClient) {
  client = passedClient;
}

async function checkState(statePath: string) {
  if (fs.existsSync(statePath)) {
    const downloadStateFile = await readFile(statePath, "utf-8");

    const downloadState = JSON.parse(downloadStateFile) as DownloadState;

    return downloadState.lastMessageId;
  }
  return 0;
}

async function saveState(messageId: number, statePath: string) {
  await writeFile(statePath, JSON.stringify({ lastMessageId: messageId }));
}

let downloadCounter = 0;
let skippedCounter = 0;
let retryFailedCount = 0;
let startTime: number;

async function downloadItems(
  channel: Entity,
  channelName: string,
  downloadLimit: number,
  statePath: string,
  savePath: string,
  downloadMode: "download" | "retry",
  failedMessages: Api.Message[]
): Promise<Api.Message[]> {
  console.log(`Downloading videos from : ${channelName}`);
  startTime = Date.now();

  const beginId = await checkState(statePath);

  for await (const message of client.iterMessages(channel, {
    reverse: true,
    limit: Infinity,
    minId: beginId
  })) {
    if (!message.video) {
      await saveState(message.id, statePath);
      continue;
    }

    if (downloadCounter >= downloadLimit) break;

    const filePath = path.join(savePath, `${message.id}.mp4`);

    if (fs.existsSync(filePath)) {
      console.log(`Skipping ${message.id} (already exists)`);
      skippedCounter++;
      continue;
    }

    console.log("");
    console.log(`Downloading message ${message.id}`);

    await download(message, filePath, downloadMode, failedMessages);
  }
  return failedMessages;
}

async function download(
  message: Api.Message,
  filePath: string,
  downloadMode: "download" | "retry",
  failedMessages?: Api.Message[]
) {
  const bar = new SingleBar(
    {
      format: `[{bar}] {percentage}% | {value}/{total} MB | msg ${message.id}`
    },
    Presets.shades_classic
  );

  const keepAliveInterval = setInterval(() => {
    client.getMe().catch(() => {});
  }, 20_000);

  try {
    bar.start(100, 0);
    await client.downloadMedia(message, {
      outputFile: filePath,
      progressCallback: (downloaded: any, total: any) => {
        const downloadedParsed = Number(downloaded);
        const totalParsed = Number(total);

        if (totalParsed > 0) {
          bar.setTotal(Math.round((totalParsed / 1_000_000) * 100) / 100);
          bar.update(Math.round((downloadedParsed / 1_000_000) * 100) / 100);
        }
      }
    });
    bar.stop();
    console.log("");
    console.log(`Done: ${message.id}.mp4 \n`);
    downloadCounter++;
  } catch (err) {
    if (downloadMode === "download") {
      console.error(`Failed: ${message.id}`, err);
      failedMessages?.push(message);
    }
    if (downloadMode === "retry") {
      console.error(`\nRetry failed: ${message.id}:`, err);
      retryFailedCount++;
    }
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

    bar.stop();
  } finally {
    clearInterval(keepAliveInterval);
  }
}

async function retryFailedDownloads(
  failedMessages: Api.Message[],
  savePath: string,
  downloadMode: "download" | "retry"
) {
  for (const message of failedMessages) {
    const filePath = path.join(savePath, `${message.id}.mp4`);
    await download(message, filePath, downloadMode);
  }
}

function printStats() {
  const elapsed = Date.now() - startTime;
  const minutes = Math.floor(elapsed / 60_000);
  const seconds = Math.floor((elapsed % 60_000) / 1_000);
  const elapsedStr = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;

  console.log("─────────────────────────");
  console.log(`Downloaded : ${downloadCounter}`);
  console.log(`Skipped    : ${skippedCounter}`);
  console.log(`Failed     : ${retryFailedCount}`);
  console.log(`Time taken : ${elapsedStr}`);
  console.log("─────────────────────────");
}

export { downloadItems, setClient, retryFailedDownloads, printStats };
