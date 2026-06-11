import fs from "node:fs";

function ensureDownloadDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export { ensureDownloadDir };
