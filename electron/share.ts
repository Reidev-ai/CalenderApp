import { app, shell } from "electron";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";

export type ShareFile = { format: "png" | "xlsx"; bytes: Uint8Array; period: string };
const folders = new Set<string>();

export async function prepareShare(file: ShareFile) {
  if (!file || !(file.bytes instanceof Uint8Array) || file.bytes.length > 64 * 1024 * 1024
    || !["png", "xlsx"].includes(file.format) || typeof file.period !== "string" || !/^[0-9月日_-]{4,30}$/.test(file.period)) {
    throw new Error("送信用ファイルを確認してください");
  }
  const signature = file.format === "png" ? "89504e470d0a1a0a" : "504b0304";
  if (!Buffer.from(file.bytes.subarray(0, signature.length / 2)).equals(Buffer.from(signature, "hex"))) {
    throw new Error("ファイルの形式が正しくありません");
  }
  const directory = await mkdtemp(join(app.getPath("temp"), "Calender-"));
  folders.add(directory);
  const path = join(directory, "予定表-" + file.period + "." + file.format);
  await writeFile(path, file.bytes, { flag: "wx", mode: 0o600 });
  shell.showItemInFolder(path);
}

export async function cleanShareFiles() {
  await Promise.allSettled([...folders].map(folder => rm(folder, {recursive:true, force:true})));
}
