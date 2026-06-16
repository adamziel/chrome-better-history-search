import { mkdir, rm, cp, readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
const dist = path.join(root, "dist");
const stage = path.join(dist, "extension");
const zipName = `chrome-better-history-search-v${manifest.version}.zip`;
const zipPath = path.join(dist, zipName);

const entries = [
  "manifest.json",
  "README.md",
  "LICENSE",
  "icons",
  "src",
  "vendor"
];

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      stdio: "inherit"
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
    child.on("error", reject);
  });
}

await rm(dist, { recursive: true, force: true });
await mkdir(stage, { recursive: true });

for (const entry of entries) {
  await cp(path.join(root, entry), path.join(stage, entry), { recursive: true });
}

await run("zip", ["-qr", zipPath, "."], { cwd: stage });

console.log(`Packaged ${pkg.name} ${manifest.version}`);
console.log(zipPath);
