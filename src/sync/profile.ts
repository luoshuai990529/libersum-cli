import { existsSync, lstatSync, readdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkName, install, json, noLink, snapshot, writeJson, type Tree } from "./files.js";

export function roots(home: string) {
  return {
    shared: join(home, ".agents", "skills"),
    codex: join(resolve(home, process.env.CODEX_HOME || ".codex"), "skills"),
    "claude-code": join(home, ".claude", "skills"),
    pi: join(resolve(home, process.env.PI_CODING_AGENT_DIR || ".pi/agent"), "skills"),
  };
}
type Agent = keyof ReturnType<typeof roots>;
type Entry = { name: string; agents: Agent[]; variants?: Agent[]; source?: Record<string, string> };
type Manifest = { version: number; skills: Entry[] };
type Hashes = Record<string, string>;
export type Options = { home: string; repo: string; agent?: string; skill?: string[]; dryRun?: boolean };

function provenance(home: string, name: string) {
  const lock = json<{ skills?: Record<string, Record<string, string>> }>(join(home, ".agents", ".skill-lock.json"), {});
  const data = lock.skills?.[name];
  if (!data || !/^[\w.-]+(?:\/[\w.-]+)?$/.test(data.source)) return;
  const result: Record<string, string> = { source: data.source };
  for (const key of ["commit", "skillFolderHash", "wellKnownDigest", "skillPath"]) {
    if (data[key] && /^[\w.\-/:]+$/.test(data[key]) && !data[key].startsWith("/")) result[key] = data[key];
  }
  return result;
}

export function syncProfile(mode: "export" | "restore", opts: Options) {
  const { home, repo, dryRun, agent } = opts;
  const paths = roots(home);
  const agents = Object.keys(paths) as Agent[];
  const valid = (a: string): a is Agent => agents.includes(a as Agent);
  if (agent && !valid(agent)) throw new Error(`Unknown agent: ${agent}`);
  const manifestFile = join(repo, "skills.json");
  const lockFile = join(repo, "skills.lock.json");
  const stateFile = join(home, ".libersum-cli", "sync-state.json");
  const state = new Map(Object.entries(json<Hashes>(stateFile, {})));
  const manifest = json<Manifest>(manifestFile, { version: 1, skills: [] });
  const hashes = new Map(Object.entries(json<Hashes>(lockFile, {})));
  const selected = new Set(opts.skill);
  const entries = manifest.skills;
  if (manifest.version !== 1 || !Array.isArray(entries)) throw new Error("Invalid skills.json");
  const used = new Set<string>();
  for (const e of entries) {
    checkName(e.name);
    if (used.has(e.name.toLowerCase()) || !e.agents.length || !e.agents.every(valid) ||
        new Set(e.agents).size !== e.agents.length || e.variants?.some(a => !e.agents.slice(1).includes(a)))
      throw new Error(`Invalid profile: ${e.name}`);
    used.add(e.name.toLowerCase());
  }
  const fresh = new Set<string>();
  for (const name of selected) {
    checkName(name);
    if (entries.some(e => e.name === name)) continue;
    if (mode !== "export" || used.has(name.toLowerCase())) throw new Error(`Unknown skill: ${name}`);
    const found = agents.filter(a => existsSync(join(paths[a], name, "SKILL.md")));
    if (!found.length) throw new Error(`Skill not installed: ${name}`);
    entries.push({ name, agents: found, source: provenance(home, name) });
    fresh.add(name);
    used.add(name.toLowerCase());
  }
  if (!entries.length) {
    if (mode === "export") {
      const available = new Set(agents.flatMap(a => existsSync(paths[a]) ? readdirSync(paths[a]).filter(n =>
        !n.startsWith(".") && existsSync(join(paths[a], n, "SKILL.md"))) : []));
      console.log("Select reviewed skills with --skill", [...available].sort().join(" "));
      return;
    }
    throw new Error("Missing or empty skills.json");
  }
  if (mode === "export" && agent) throw new Error("Export follows the saved agent list");
  const changes: { tree: Tree; target: string; previous?: string }[] = [];
  const conflicts: string[] = [];
  const managedRoots = [...Object.values(paths), join(home, ".libersum-cli", "skills")];
  const destinations = new Map<string, string>();
  let checked = 0;
  for (const entry of entries.sort((a,b) => a.name.localeCompare(b.name, "en"))) {
    const name = entry.name;
    if (selected.size && !selected.has(name)) continue;
    const groups = new Map<string, { tree?: Tree; targets: Map<string, string> }>();
    let primary: string | undefined;
    for (const a of entry.agents) {
      if (agent && a !== agent && !(agent === "codex" && a === "shared")) continue;
      const local = join(paths[a], name);
      let localTree: Tree | undefined;
      if (mode === "export") {
        if (!existsSync(local)) continue;
        localTree = snapshot(realpathSync(local), true);
        primary ??= localTree.digest;
        if (fresh.has(name) && primary !== localTree.digest) (entry.variants ??= []).push(a);
      }
      const variant = entry.variants?.includes(a);
      const key = variant ? `variants/${a}/${name}` : `skills/${name}`;
      const stored = join(repo, key);
      noLink(join(repo, variant ? "variants" : "skills"));
      if (variant) noLink(join(repo, "variants", a));
      const group = groups.get(key) ?? { targets: new Map<string, string>(), tree: undefined };
      if (!groups.has(key)) {
        if (noLink(stored)) group.tree = snapshot(stored);
        if (fresh.has(name) ? group.tree || hashes.has(key) : !group.tree || group.tree.digest !== hashes.get(key))
          throw new Error(`Invalid snapshot or checksum: ${key}`);
        groups.set(key, group);
      }
      if (localTree) group.targets.set(local, localTree.digest);
      checked++;
      const base = hashes.get(key);
      if (localTree) {
        if (localTree.digest === base || (base && state.get(local) === localTree.digest)) continue;
        if ((!fresh.has(name) && state.get(local) !== base) ||
            (group.tree && group.tree.digest !== base && group.tree.digest !== localTree.digest)) {
          conflicts.push(local);
        } else group.tree = localTree;
      } else {
        const tree = group.tree!;
        const stat = lstatSync(local, { throwIfNoEntry: false });
        // On Mac multiple agents may point at the same managed directory.
        // Never replace a symlink or redirect a write to an arbitrary project.
        const target = stat ? realpathSync(local) : local;
        const current = stat ? snapshot(target).digest : undefined;
        const planned = destinations.get(target);
        if (planned && planned !== tree.digest) conflicts.push(local);
        if (current !== tree.digest) {
          const external = stat?.isSymbolicLink() && !managedRoots.some(root =>
            existsSync(root) && join(realpathSync(root), name) === target);
          if (current && (external || current !== state.get(local))) conflicts.push(local);
          else if (!planned) changes.push({ tree, target, previous: current });
        }
        destinations.set(target, tree.digest);
        state.set(local, tree.digest);
      }
    }
    if (mode === "export") {
      for (const [key, group] of groups) {
        const tree = group.tree!;
        const old = hashes.get(key);
        if (old !== tree.digest) {
          changes.push({ tree, target: join(repo, key), previous: old });
          hashes.set(key, tree.digest);
        }
        for (const [local, digest] of group.targets) state.set(local, digest);
      }
    }
  }
  if (conflicts.length) throw new Error("Conflicting or unmanaged local copies. No skills changed.\n" + conflicts.join("\n"));
  console.log(`${mode}: checked ${checked}, changes ${changes.length}${dryRun ? " (preview)" : ""}`);
  for (const change of changes) {
    if (dryRun) console.log(change.target);
    else install(change.tree, change.target, change.previous, mode === "restore");
  }
  if (dryRun) return;
  if (mode === "export") {
    writeJson(manifestFile, manifest);
    writeJson(lockFile, Object.fromEntries([...hashes].sort()));
  }
  writeJson(stateFile, Object.fromEntries(state));
}
