import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdtemp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";

const script = resolve("electron/installer/protect-calendar-data.ps1");
const powershell = process.env.CALENDAR_POWERSHELL || (process.platform === "win32" ? "powershell.exe" : "pwsh");
const available = spawnSync(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "$PSVersionTable.PSVersion.ToString()"], { encoding: "utf8" });
const skip = available.status === 0 ? false : "PowerShell is unavailable; run these tests on Windows or set CALENDAR_POWERSHELL";

function assertSuccessfulRun(result) {
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "calender-installer-test-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const appData = join(root, "日本語 [test] space");
  const source = join(appData, "Calender");
  const backupRoot = join(appData, "Calender-backups");
  const install = join(root, "Programs", "Calender");
  await mkdir(appData);
  return { root, appData, source, backupRoot, install,
    run: (directory = install, extraEnv = {}) => spawnSync(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-InstallDirectory", directory], {
      env: { ...process.env, APPDATA: appData, ...extraEnv }, encoding: "utf8", timeout: 60_000,
    }),
  };
}

test("installer protects data before uninstalling; original data is never removed by NSIS", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  const hook = await readFile(pkg.build.nsis.include, "utf8");
  const section = await readFile("node_modules/app-builder-lib/templates/nsis/installSection.nsh", "utf8");
  assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false);
  assert.ok(section.indexOf("!insertmacro CHECK_APP_RUNNING") < section.indexOf("!insertmacro uninstallOldVersion"));
  assert.match(hook, /!ifndef BUILD_UNINSTALLER\s+!macro customCheckAppRunning/);
  assert.match(hook, /ExecToStack[\s\S]+protect-calendar-data.ps1/);
  assert.match(hook, /\$0 != 0[\s\S]+SetErrorLevel 21\s+Quit/);
  assert.doesNotMatch(hook, /KILL_PROCESS|Stop-Process|taskkill|RMDir/);
});

test("fresh install leaves no empty backup or user database", { skip }, async (t) => {
  const f = await fixture(t);
  assertSuccessfulRun(f.run());
  assert.deepEqual(await readdir(f.appData), []);
});

test("manual update preserves the whole user folder in verified, independent backups", { skip }, async (t) => {
  const f = await fixture(t);
  const files = { "calendar.sqlite": Buffer.from("SQLite fixture\0\xff", "binary"), "images/photo": Buffer.from([0, 255, 1, 2]), "Local Storage/leveldb/settings": Buffer.from("設定"), "backup-manifest.json": Buffer.from("original file") };
  await mkdir(join(f.source, "images"), { recursive: true });
  await mkdir(join(f.source, "Local Storage/leveldb"), { recursive: true });
  await mkdir(join(f.source, "empty"));
  for (const [path, bytes] of Object.entries(files)) await writeFile(join(f.source, path), bytes);
  assertSuccessfulRun(f.run());
  const [name] = await readdir(f.backupRoot);
  const backup = join(f.backupRoot, name);
  const manifest = JSON.parse(await readFile(join(backup, "backup-manifest.json"), "utf8"));
  assert.equal(manifest.scope, "user-data");
  for (const [path, bytes] of Object.entries(files)) {
    assert.deepEqual(await readFile(join(backup, "data", path)), bytes);
    assert.deepEqual(await readFile(join(f.source, path)), bytes);
    assert.equal(manifest.files.find(file => file.path === path).sha256, createHash("sha256").update(bytes).digest("hex"));
  }
  assert.deepEqual(await readdir(join(backup, "data/empty")), []);
  await writeFile(join(f.source, "calendar.sqlite"), "changed DB");
  assertSuccessfulRun(f.run());
  assert.equal((await readdir(f.backupRoot)).length, 2);
  assert.deepEqual(await readFile(join(backup, "data/calendar.sqlite")), files["calendar.sqlite"]);
});

test("unavailable backups and overlapping install locations abort without changing old files", { skip }, async (t) => {
  const f = await fixture(t);
  await mkdir(f.source);
  await mkdir(f.install, { recursive: true });
  await writeFile(join(f.source, "calendar.sqlite"), "existing DB");
  await writeFile(join(f.install, "Calender.exe"), "old application");
  await writeFile(f.backupRoot, "blocked destination");
  assert.equal(f.run().status, 21);
  await rm(f.backupRoot);
  for (const path of [f.source, f.appData, join(f.source, "program"), f.backupRoot]) assert.equal(f.run(path).status, 21);
  assert.deepEqual(await readdir(f.appData), ["Calender"]);
  assert.equal(await readFile(join(f.source, "calendar.sqlite"), "utf8"), "existing DB");
  assert.equal(await readFile(join(f.install, "Calender.exe"), "utf8"), "old application");
});

test("linked user data is refused and incomplete backup copies are removed", { skip }, async (t) => {
  const f = await fixture(t);
  await mkdir(f.source);
  await writeFile(join(f.source, "calendar.sqlite"), "existing DB");
  if (process.platform === "win32") {
    const target = join(f.root, "junction-target");
    await mkdir(target);
    await symlink(target, join(f.source, "linked"), "junction");
  } else {
    await symlink(join(f.source, "calendar.sqlite"), join(f.source, "linked"));
  }
  assert.equal(f.run().status, 21);
  assert.deepEqual(await readdir(f.backupRoot), []);
  assert.equal(await readFile(join(f.source, "calendar.sqlite"), "utf8"), "existing DB");
});

test("an open old application aborts the update without killing it or copying live data", { skip }, async (t) => {
  const f = await fixture(t);
  await mkdir(f.source);
  await writeFile(join(f.source, "calendar.sqlite"), "existing DB");
  const executable = join(f.root, process.platform === "win32" ? "Calender.exe" : "Calender");
  await copyFile(process.execPath, executable);
  const child = spawn(executable, ["-e", "setTimeout(() => {}, 45000)"], { stdio: "ignore" });
  try {
    await once(child, "spawn");
    const result = f.run();
    assert.equal(result.status, 20, result.stdout + result.stderr);
    assert.equal(child.exitCode, null);
    assert.deepEqual(await readdir(f.appData), ["Calender"]);
    assert.equal(await readFile(join(f.source, "calendar.sqlite"), "utf8"), "existing DB");
  } finally {
    if (child.exitCode === null) { child.kill(); await once(child, "exit"); }
  }
});

test("silent upgrades report uninstall errors without waiting for a dialog", async () => {
  const hook = await readFile("electron/installer/backup.nsh", "utf8");
  for (const name of ["customUnInstallCheck", "customUnInstallCheckCurrentUser"]) {
    assert.ok(hook.includes(`!macro ${name}\n  !insertmacro calendarCheckUninstall`));
  }
  const check = hook.split("!macro calendarCheckUninstall\n")[1].split("!macroend")[0];
  assert.match(check, /\$\{Errors\}\s+StrCpy \$R0 22/);
  assert.match(check, /\$R0 != 0[\s\S]*MessageBox .*\/SD IDOK\s+SetErrorLevel \$R0\s+Quit/);
});

test("macOS packaging uses matching NSIS icons and limits the repair to the legacy product", async () => {
  const hook = await readFile("electron/installer/backup.nsh", "utf8");
  assert.match(hook, /!ifndef MUI_UNICON\s+!define MUI_UNICON .*modern-install\.ico"/);
  assert.match(hook, /!if "\$\{APP_ID\}" == "com.reidevai.calender"\s+!if "\$\{PRODUCT_FILENAME\}" == "Calender"\s+File .*repair-015\.ps1/);
  const repairStep = hook.search(/^\s*File \/oname=.*repair-015\.ps1/m);
  assert.ok(hook.indexOf("SetErrorLevel 21") >= 0 && repairStep > hook.indexOf("SetErrorLevel 21"));
  const repair = await readFile("electron/installer/repair-015.ps1", "utf8");
  assert.match(repair, /F712B49EEFAA4864857226CB4DA1F2BE86FD358C6A5C10CE95355BEFAA1DD7A6/);
  assert.match(repair, /DC97A77B4078979743AFC416E6E057923B92ECBA8C88CDFF4964D844E9652327/);
  assert.doesNotMatch(repair, /Remove-Item|Stop-Process/);
});
