import { readFile } from "node:fs/promises";

import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";

export async function createTelegramClient() {
  const session = await readFile("session.txt", "utf-8");

  const apiId = Number(process.env.API_ID);
  const apiHash = process.env.API_HASH;

  if (!apiId || !apiHash) {
    throw new Error("API_ID or API_HASH missing");
  }

  const client = new TelegramClient(
    new StringSession(session),
    apiId,
    apiHash,
    {
      connectionRetries: 5
    }
  );

  await client.connect();

  return client;
}
