import fs from "node:fs/promises";

import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { input, password } from "@inquirer/prompts";

async function login(): Promise<TelegramClient> {
  const apiId = Number(process.env.API_ID);
  const apiHash = process.env.API_HASH;

  if (!apiId || !apiHash) {
    throw new Error("API_ID or API_HASH missing");
  }
  const stringSession = new StringSession("");

  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5
  });

  await client.start({
    phoneNumber: async () => input({ message: "Phone Number: " }),
    password: async () => password({ message: "2FA Password: " }),
    phoneCode: async () => input({ message: "Telegram Code: " }),

    onError: console.error
  });

  const sessionString = (client.session as StringSession).save();

  await fs.writeFile("session.txt", sessionString, "utf-8");

  console.log("Session saved. ");
  return client;
}

export default login;
