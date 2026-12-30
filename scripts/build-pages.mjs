import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const apiDir = path.join(root, "app", "api");
const backupDir = fs.mkdtempSync(path.join(root, ".api-pages-backup-"));
const apiBackupDir = path.join(backupDir, "api");
const outDir = path.join(root, "out");
const nextDir = path.join(root, ".next");

// Determine basePath: explicit env var wins; otherwise infer from GitHub Actions repo name.
let basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
if (!basePath && process.env.GITHUB_REPOSITORY) {
  const repoName = process.env.GITHUB_REPOSITORY.split("/")[1] || "";
  if (repoName && !repoName.endsWith(".github.io")) {
    basePath = `/${repoName}`;
  }
}

console.log(`[build:pages] Building static GitHub Pages export (basePath="${basePath || "/"}")...`);

let movedApi = false;

try {
  // Clean previous .next and out to avoid stale route type references to /api/*
  fs.rmSync(nextDir, { recursive: true, force: true });
  fs.rmSync(outDir, { recursive: true, force: true });

  if (fs.existsSync(apiDir)) {
    fs.renameSync(apiDir, apiBackupDir);
    movedApi = true;
  }

  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const args = ["build", ...(process.platform === "win32" ? ["--webpack"] : [])];

  const result = spawnSync(process.execPath, [nextBin, ...args], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      GITHUB_PAGES: "true",
      NEXT_PUBLIC_STATIC_EXPORT: "true",
      NEXT_PUBLIC_BASE_PATH: basePath,
    },
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Next.js static export failed with status ${result.status ?? "unknown"}.`);
  }

  // GitHub Pages needs .nojekyll so _next/ assets are served properly.
  fs.writeFileSync(path.join(outDir, ".nojekyll"), "", "utf8");
  console.log("[build:pages] Static export ready in ./out (with .nojekyll).");
} finally {
  if (movedApi && fs.existsSync(apiBackupDir)) {
    fs.renameSync(apiBackupDir, apiDir);
  }
  fs.rmSync(backupDir, { recursive: true, force: true });
}
