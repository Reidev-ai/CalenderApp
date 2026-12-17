import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, open, readdir, realpath, rename, rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

async function digest(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function inventory(directory: string, paths = ["calendar.sqlite", "images"]): Promise<{ path: string; size: number; sha256: string }[]> {
  const files = [];
  for (const path of paths.sort()) {
    const fullPath = join(directory, path);
    const info = await lstat(fullPath);
    if (info.isSymbolicLink()) throw new Error("バックアップ対象にリンクが含まれています");
    if (info.isDirectory()) {
      files.push(...await inventory(directory, (await readdir(fullPath)).map((name) => `${path}/${name}`)));
    } else if (info.isFile()) files.push({ path, size: info.size, sha256: await digest(fullPath) });
    else throw new Error("バックアップできないファイル形式です");
  }
  return files;
}

// The caller serializes this with all DB and image writes. Chromium's live caches
// are excluded here; the installer copies the entire userData folder after exit.
export async function backupCalendarData(directory: string, backupRoot: string) {
  function assertOutside(source: string, target: string) {
    const child = relative(source, target);
    if (!child || (!isAbsolute(child) && child !== ".." && !child.startsWith(`..${sep}`))) {
      throw new Error("バックアップ先は保存データの外側にしてください");
    }
  }
  assertOutside(resolve(directory), resolve(backupRoot));
  const createdAt = new Date().toISOString();
  const name = `${createdAt.replace(/[:.]/g, "-")}-${randomUUID()}`;
  const partial = join(backupRoot, `.partial-${name}`);
  const completed = join(backupRoot, name);
  await mkdir(backupRoot, { recursive: true });
  assertOutside(await realpath(directory), await realpath(backupRoot));
  await mkdir(partial);
  try {
    const files = await inventory(directory);
    await mkdir(join(partial, "data", "images"), { recursive: true });
    for (const file of files) {
      const target = join(partial, "data", file.path);
      await mkdir(resolve(target, ".."), { recursive: true });
      await copyFile(join(directory, file.path), target);
      const handle = await open(target, "r+");
      try { await handle.sync(); } finally { await handle.close(); }
      if (await digest(target) !== file.sha256) throw new Error("バックアップの検証に失敗しました");
    }
    if (JSON.stringify(files) !== JSON.stringify(await inventory(directory))) throw new Error("バックアップ中にデータが変更されました");
    const manifest = await open(join(partial, "backup-manifest.json"), "wx");
    try {
      await manifest.writeFile(JSON.stringify({ version: 1, createdAt, scope: "calendar-data", files }, null, 2));
      await manifest.sync();
    } finally { await manifest.close(); }
    await rename(partial, completed);
    return completed;
  } catch (error) {
    await rm(partial, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}
