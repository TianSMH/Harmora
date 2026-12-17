import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SKILL_DIR = path.resolve(__dirname, "..");

export function resolveRuntimeDir(explicitDir) {
  if (explicitDir && explicitDir.trim().length > 0) {
    return path.resolve(explicitDir);
  }
  if (process.env.HARMORA_CACHE_DIR && process.env.HARMORA_CACHE_DIR.trim().length > 0) {
    return path.resolve(process.env.HARMORA_CACHE_DIR);
  }
  return path.join(os.homedir(), ".cache", "harmora", "runtime");
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function collectFilesSorted(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesSorted(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out.sort();
}

function computeTemplateHash(templateDir, scriptsDir) {
  const hash = crypto.createHash("sha256");
  const files = [
    ...collectFilesSorted(templateDir),
    ...collectFilesSorted(scriptsDir).filter(
      (f) => f.endsWith(".ts") || f.endsWith(".py")
    ),
  ];
  for (const f of files) {
    hash.update(path.relative(SKILL_DIR, f));
    hash.update(fs.readFileSync(f));
  }
  return hash.digest("hex");
}

function copyDirRecursive(src, dest, options = {}) {
  const { preserveExistingFiles = false } = options;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath, options);
    } else if (entry.isFile()) {
      if (preserveExistingFiles && fs.existsSync(destPath)) {
        continue;
      }
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function runNpmInstall(runtimeDir) {
  const nodeDir = path.dirname(process.execPath);
  const npmCliCandidates = [
    path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ];
  const npmCli = npmCliCandidates.find((p) => fs.existsSync(p));

  let res;
  if (npmCli) {
    res = spawnSync(process.execPath, [npmCli, "install", "--no-audit", "--no-fund"], {
      cwd: runtimeDir,
      stdio: "inherit",
    });
  } else if (process.platform === "win32") {
    res = spawnSync("cmd.exe", ["/d", "/c", "npm.cmd", "install", "--no-audit", "--no-fund"], {
      cwd: runtimeDir,
      stdio: "inherit",
    });
  } else {
    res = spawnSync("npm", ["install", "--no-audit", "--no-fund"], {
      cwd: runtimeDir,
      stdio: "inherit",
    });
  }

  if (res.status !== 0) {
    throw new Error(`npm install failed in ${runtimeDir} with exit code ${res.status}`);
  }
}

function runTsxScript(runtimeDir, scriptPath, extraArgs = []) {
  const tsxCli = path.join(runtimeDir, "node_modules", "tsx", "dist", "cli.mjs");
  if (!fs.existsSync(tsxCli)) {
    throw new Error(`tsx CLI not found at ${tsxCli}`);
  }
  const res = spawnSync(process.execPath, [tsxCli, scriptPath, ...extraArgs], {
    cwd: runtimeDir,
    stdio: "inherit",
  });
  if (res.status !== 0) {
    throw new Error(`Script ${scriptPath} exited with code ${res.status}`);
  }
}

export function ensureRuntime(options = {}) {
  const {
    cacheDir,
    forceInstall = false,
    forceSfx = false,
    skipBrowser = false,
    quiet = false,
  } = options;

  const runtimeDir = resolveRuntimeDir(cacheDir);
  const templateDir = path.join(SKILL_DIR, "runtime-template");
  const scriptsDir = path.join(SKILL_DIR, "scripts");
  const assetsDir = path.join(SKILL_DIR, "assets");

  const templatePkgPath = path.join(templateDir, "package.json");
  const packageHash = sha256File(templatePkgPath);
  const templateHash = computeTemplateHash(templateDir, scriptsDir);
  const sfxHash = sha256File(path.join(scriptsDir, "generate-sfx.ts"));
  const manifestPath = path.join(runtimeDir, ".harmora-manifest.json");

  let manifest = {};
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch {
      manifest = {};
    }
  }

  const hasNodeModules =
    fs.existsSync(path.join(runtimeDir, "node_modules", "remotion")) &&
    fs.existsSync(path.join(runtimeDir, "node_modules", "tsx", "dist", "cli.mjs"));

  const needsInstall = forceInstall || !hasNodeModules || manifest.packageHash !== packageHash;
  const needsBrowser = !skipBrowser && (needsInstall || !manifest.browserEnsured);
  const needsSync = forceInstall || needsInstall || manifest.templateHash !== templateHash;
  const needsSfx =
    forceSfx ||
    forceInstall ||
    needsInstall ||
    manifest.sfxHash !== sfxHash ||
    !fs.existsSync(path.join(runtimeDir, "public", "assets", "sfx", "whoosh.wav")) ||
    !fs.existsSync(path.join(runtimeDir, "public", "assets", "bgm", "stem-curiosity.wav"));

  if (!needsSync && !needsBrowser && !needsSfx) {
    return runtimeDir;
  }

  fs.mkdirSync(runtimeDir, { recursive: true });

  if (needsSync) {
    for (const fileName of ["package.json", "tsconfig.json", "remotion.config.ts"]) {
      fs.copyFileSync(path.join(templateDir, fileName), path.join(runtimeDir, fileName));
    }
    fs.mkdirSync(path.join(runtimeDir, "src"), { recursive: true });
    for (const fileName of ["index.ts", "Root.tsx"]) {
      fs.copyFileSync(
        path.join(templateDir, "src", fileName),
        path.join(runtimeDir, "src", fileName)
      );
    }
    copyDirRecursive(
      path.join(templateDir, "src", "core"),
      path.join(runtimeDir, "src", "core")
    );
    copyDirRecursive(
      path.join(templateDir, "src", "active"),
      path.join(runtimeDir, "src", "active"),
      { preserveExistingFiles: true }
    );

    const runtimeScriptsDir = path.join(runtimeDir, "scripts");
    fs.mkdirSync(runtimeScriptsDir, { recursive: true });
    for (const entry of fs.readdirSync(scriptsDir, { withFileTypes: true })) {
      if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".py"))) {
        fs.copyFileSync(
          path.join(scriptsDir, entry.name),
          path.join(runtimeScriptsDir, entry.name)
        );
      }
    }
  }

  if (needsInstall) {
    if (!quiet) {
      console.log(`[harmora] Installing cached Remotion runtime at ${runtimeDir}...`);
    }
    runNpmInstall(runtimeDir);
  }

  if (needsSfx) {
    const runtimeScriptsDir = path.join(runtimeDir, "scripts");
    const outAssetsDir = path.join(runtimeDir, "public", "assets");
    runTsxScript(runtimeDir, path.join(runtimeScriptsDir, "generate-sfx.ts"), ["--out", outAssetsDir]);
    fs.rmSync(path.join(outAssetsDir, "bgm", "editorial-pulse.wav"), { force: true });
  }

  // Always sync curated offline real-foley vault & custom drop-in SFX when present
  const shouldSyncVault = needsSync || needsSfx || !fs.existsSync(path.join(runtimeDir, "public", "assets", "sfx-vault"));
  if (shouldSyncVault && fs.existsSync(assetsDir)) {
    copyDirRecursive(assetsDir, path.join(runtimeDir, "public", "assets"));
  }

  if (needsBrowser) {
    const runtimeScriptsDir = path.join(runtimeDir, "scripts");
    runTsxScript(runtimeDir, path.join(runtimeScriptsDir, "ensure-browser.ts"));
  }

  const nextManifest = {
    packageHash,
    templateHash,
    sfxHash,
    browserEnsured: Boolean(manifest.browserEnsured || !skipBrowser),
    syncedAt: new Date().toISOString(),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(nextManifest, null, 2));

  return runtimeDir;
}

function parseFlagValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const args = process.argv.slice(2);
  const runtimeDir = ensureRuntime({
    cacheDir: parseFlagValue(args, "--cache-dir"),
    forceInstall: args.includes("--force"),
    skipBrowser: args.includes("--skip-browser"),
  });
  console.log(`[harmora] Runtime ready at ${runtimeDir}`);
}
