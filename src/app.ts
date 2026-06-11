import fs from "node:fs";
import path from "node:path";

import { createTelegramClient } from "./lib/telegram-client.js";
import { Api, type TelegramClient } from "telegram";
import { input } from "@inquirer/prompts";

import login from "./login.js";
import {
  downloadItems,
  setClient,
  retryFailedDownloads,
  printStats
} from "./download.js";
import { ensureDownloadDir } from "./lib/utils.js";

let client!: TelegramClient;
const downloadDir = process.env.DOWNLOAD_DIR || "downloads";

async function onBoard() {
  if (!fs.existsSync("session.txt")) {
    console.log("\nLogin to authenticate and save session");
    client = await login();
  } else {
    client = await createTelegramClient();

    if (!(await client.isUserAuthorized())) {
      console.error("Your session has expired. Please re-authenticate");
      client = await login();
    }
  }
}

async function listChannels() {
  const dialogs = await client.getDialogs();

  console.log("\nAVAILABLE CHANNELS: \n");

  for (const dialog of dialogs) {
    if (dialog.isChannel) {
      console.log(`${dialog.id} — ${dialog.title}`);
    }
  }
}

async function startDownloading() {
  const channelInput = await input({
    message: "Please input channel ID or channel name"
  });
  const parsed = Number(channelInput);
  const channelId = Number.isNaN(parsed) ? channelInput : parsed;
  const channel = await client.getEntity(channelId);
  const channelName =
    channel instanceof Api.Channel || channel instanceof Api.Chat ?
      channel.title
    : "channel";
  const rawLimit = Number(
    await input({
      message:
        "Please enter number of videos to be downloaded, 0 for all videos."
    })
  );
  const downloadLimit = rawLimit === 0 ? Infinity : rawLimit;

  const savePath = path.join(downloadDir, channelName);
  const statePath = path.join(savePath, "state.json");
  ensureDownloadDir(savePath);
  setClient(client);

  let failedMessages: Api.Message[] = [];
  await downloadItems(
    channel,
    channelName,
    downloadLimit,
    statePath,
    savePath,
    "download",
    failedMessages
  );

  if (failedMessages.length > 0) {
    console.log("There are " + failedMessages.length + " failed downloads.");
    const response = await input({
      message:
        "Please enter 'Y' to retry failed downloads once again or 'N' for not."
    });
    if (response.toLowerCase() === "y") {
      await retryFailedDownloads(failedMessages, savePath, "retry");
    }
  }
}

await onBoard();
await listChannels();
await startDownloading();
printStats();
await client.disconnect();
process.exit(0);