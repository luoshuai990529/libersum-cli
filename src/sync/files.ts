import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ignored = new Set(["node_modules", ".venv", "venv", "__pycache__", ".git", ".DS_Store",
  ".pytest_cache", ".cache", ".gitignore", ".gitattributes", ".github", "Thumbs.db"]);

export function safePart(name: string) {
  if (!name || /[<>:"/\\|?*\x00-\x1f]|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name)) {
    throw new Error(`Invalid portable filename: ${name}`);
  }
}

export function checkName(name: string) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9._-]*$/i.test(name)) throw new Error("Invalid skill name");
  safePart(name);
}

export function json<T>(file: string, fallback: T): T {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
}

export function writeJson(file: string, data: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = mkdtempSync(join(dirname(file), ".writing-"));
  try {
    writeFileSync(join(temp, "file"), JSON.stringify(data, null, 2) + "\n");
    renameSync(join(temp, "file"), file);
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

export function noLink(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) throw new Error(`Refusing linked path: ${path}`);
  return stat;
}

// Hash portable relative paths and bytes. Mode bits differ on Windows.
export function snapshot(root: string, exporting = false) {
  const hash = createHash("sha256");
  const files: string[] = [];
  function visit(prefix: string) {
    const dir = join(root, prefix);
    const seen = new Set<string>();
    for (const part of readdirSync(dir).sort()) {
      if (ignored.has(part) || /\.py[co]$/.test(part)) continue;
      safePart(part);
      const key = part.normalize("NFC").toLowerCase();
      if (seen.has(key)) throw new Error(`Case collision: ${dir}/${part}`);
      seen.add(key);
      const relative = prefix + part;
      const file = join(root, relative);
      const stat = noLink(file);
      if (stat?.isDirectory()) { visit(relative + "/"); continue; }
      if (!stat?.isFile()) throw new Error(`Unsupported file: ${file}`);
      if (/^(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.pypirc|id_rsa|id_ed25519|credentials\.json|.*\.(?:pem|p12|key|log|sqlite|db))$/i.test(part))
        throw new Error(`Review sensitive file: ${file}`);
      const bytes = readFileSync(file);
      if (exporting && /-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|github_pat_[\w]{35,}|gh[pousr]_[\w]{32,}|AKIA[A-Z0-9]{16}/.test(bytes.toString("latin1")))
        throw new Error(`Review possible credential: ${file}`);
      hash.update(relative).update("\0").update(createHash("sha256").update(bytes).digest());
      files.push(relative);
    }
  }
  visit("");
  if (!files.includes("SKILL.md")) throw new Error(`Missing SKILL.md: ${root}`);
  return { root, files, digest: hash.digest("hex") };
}

export type Tree = ReturnType<typeof snapshot>;

// Build and check the complete replacement next to its target before swapping.
export function install(tree: Tree, target: string, previous?: string, backup = false) {
  const parent = dirname(target);
  mkdirSync(parent, { recursive: true });
  const temp = mkdtempSync(join(parent, ".sync-"));
  const next = join(temp, "new");
  const old = join(temp, "old");
  try {
    for (const file of tree.files) {
      mkdirSync(dirname(join(next, file)), { recursive: true });
      copyFileSync(join(tree.root, file), join(next, file));
    }
    if (snapshot(next).digest !== tree.digest) throw new Error(`Source changed: ${tree.root}`);
    if ((noLink(target) ? snapshot(target).digest : undefined) !== previous)
      throw new Error(`Destination changed: ${target}`);
    if (previous) renameSync(target, old);
    try { renameSync(next, target); }
    catch (e) { if (previous) renameSync(old, target); throw e; }
    if (previous && backup) console.log("Backup:", old);
    else if (previous) rmSync(old, { recursive: true });
  } finally {
    if (!existsSync(old)) rmSync(temp, { recursive: true, force: true });
  }
}
