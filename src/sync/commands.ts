import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { syncProfile, type Options } from "./profile.js";

export const commands = ["export", "restore", "pull", "push"] as const;
type Command = typeof commands[number];
type RunOptions = Omit<Options, "repo"> & { yes?: boolean };

function exec(cwd: string, file: string, ...args: string[]) {
  return execFileSync(file, args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trim();
}

function checkout(source: string, opts: RunOptions) {
  if (existsSync(source) || !/^[\w-]+\/[\w-][\w.-]*$/.test(source)) return resolve(source);
  if (source.startsWith("-")) throw new Error("Invalid GitHub repository");
  const parent = join(opts.home, ".libersum-cli", "profiles");
  const path = join(parent, source);
  if (!existsSync(path)) {
    if (opts.dryRun) throw new Error("Clone the repository before previewing");
    mkdirSync(parent, { recursive: true });
    exec(parent, "gh", "repo", "clone", source, path);
  }
  if (githubOrigin(path) !== source) throw new Error("Unexpected cached repository");
  return path;
}

function githubOrigin(repo: string) {
  const url = exec(repo, "git", "remote", "get-url", "origin");
  const push = exec(repo, "git", "remote", "get-url", "--push", "--all", "origin");
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(url);
  if (!match || push !== url) throw new Error("Expected a single GitHub origin");
  return match[1];
}

function assertPrivate(repo: string) {
  const name = githubOrigin(repo);
  if (exec(repo, "gh", "api", "--hostname", "github.com", "repos/" + name, "--jq", ".visibility") !== "private")
    throw new Error("Push requires a private GitHub repository");
}

export function runSync(command: Command, source: string, opts: RunOptions) {
  const repo = checkout(source, opts);
  const options = { ...opts, repo };
  if (command === "export" || command === "restore") return syncProfile(command, options);
  if (opts.dryRun && command === "pull") throw new Error("Use restore --dry-run for the checked-out profile");
  const git = (...args: string[]) => exec(repo, "git", ...args);
  if (realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(repo) || git("branch", "--show-current") !== "main")
    throw new Error("Run sync in the profile repository on main");
  if (git("status", "--porcelain")) throw new Error("Review uncommitted profile files before syncing");
  if (command === "pull") {
    git("pull", "--ff-only", "origin", "main");
    return syncProfile("restore", options);
  }
  if (!opts.yes || opts.dryRun) {
    syncProfile("export", { ...options, dryRun: true });
    console.log("Preview only. Review files before using push --yes.");
    return;
  }
  assertPrivate(repo);
  git("fetch", "origin", "main");
  if (git("rev-parse", "HEAD") !== git("rev-parse", "FETCH_HEAD"))
    throw new Error("Local and remote commits differ. Review and pull before pushing.");
  syncProfile("export", options);
  const paths = ["skills.json", "skills.lock.json", "skills", "variants"].filter(p => existsSync(join(repo, p)));
  git("add", "--", ...paths);
  if (!git("diff", "--cached", "--name-only")) return;
  git("commit", "-m", "Update reviewed skill snapshots");
  assertPrivate(repo);
  git("push", "origin", "HEAD:main");
}
