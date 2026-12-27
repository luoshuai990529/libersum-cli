import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { syncProfile } from "../src/sync/profile.js";
import { runSync } from "../src/sync/commands.js";

function fixture(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), "sync test-"));
  t.after(() => rmSync(base, { force: true, recursive: true }));
  const repo = join(base, "repo");
  const home = join(base, "Mac");
  const other = join(base, "PC");
  const shared = (dir: string, name = "foo") => join(dir, ".agents", "skills", name, "SKILL.md");
  const claude = (dir: string) => join(dir, ".claude", "skills", "foo", "SKILL.md");
  const stored = join(repo, "skills", "foo", "SKILL.md");
  const put = (file: string, text: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  put(shared(home), "v1");
  const save = () => syncProfile("export", { home, repo, skill: ["foo"] });
  const restore = () => syncProfile("restore", { home: other, repo });
  return { home, repo, shared, claude, other, stored, put, save, restore };
}

test("export accepts only reviewed names, excludes caches and keeps agent-specific variants", t => {
  const { home, repo, shared, claude, other, put, save, restore } = fixture(t);
  put(shared(home, "work-only"), "private");
  put(claude(home), "variant");
  put(join(dirname(shared(home)), ".venv", "bin", "python"), "cache");
  save();
  assert.equal(existsSync(join(repo, "skills", "work-only")), false);
  assert.equal(existsSync(join(repo, "skills", "foo", ".venv")), false);
  syncProfile("restore", { home: other, repo, dryRun: true });
  assert.equal(existsSync(other), false);
  restore();
  restore();
  assert.equal(readFileSync(shared(other), "utf8"), "v1");
  assert.equal(readFileSync(claude(other), "utf8"), "variant");
});

test("round trip edits, fast forward unchanged copies and stop on conflicting edits", t => {
  const { home, repo, shared, other, put, save, restore } = fixture(t);
  save();
  restore();
  put(shared(other), "v2");
  syncProfile("export", { home: other, repo });
  syncProfile("restore", { home, repo });
  assert.equal(readFileSync(shared(home), "utf8"), "v2");
  put(shared(home), "v3");
  put(shared(other), "fork");
  save();
  assert.throws(restore, /Conflicting/);
  assert.throws(() => syncProfile("export", { home: other, repo }), /Conflicting/);
  assert.equal(readFileSync(shared(other), "utf8"), "fork");
});

test("reject corrupt snapshots, existing unmanaged targets, unsafe names and links", t => {
  const { home, repo, shared, other, stored, put, save, restore } = fixture(t);
  save();
  put(shared(other), "custom");
  assert.throws(restore, /Conflicting/);
  put(stored, "tampered");
  assert.throws(restore, /checksum/);
  assert.throws(() => syncProfile("export", { home, repo, skill: ["../escape"] }), /Invalid/);
  assert.throws(() => syncProfile("export", { home, repo, skill: ["con"] }), /Invalid/);
  if (process.platform !== "win32") {
    symlinkSync(shared(home), join(dirname(stored), "linked"));
    assert.throws(restore, /linked path/);
  }
});

test("no changes on preview, unsafe files or divergent edits", t => {
  const { home, repo, shared, claude, stored, put, save } = fixture(t);
  put(claude(home), "v1");
  runSync("export", repo, { home, skill: ["foo"], dryRun: true });
  assert.equal(existsSync(repo), false);
  save();
  put(claude(home), "first");
  put(shared(home), "second");
  assert.throws(save, /Conflicting/);
  assert.equal(readFileSync(stored, "utf8"), "v1");
  put(join(dirname(shared(home)), ".env"), "secret");
  assert.throws(save, /sensitive/);
});

test("install Codex profile includes shared skills and leaves other agents alone", t => {
  const { home, repo, shared, claude, other, put, save } = fixture(t);
  put(claude(home), "variant");
  save();
  runSync("restore", repo, { home: other, agent: "codex" });
  assert.equal(existsSync(shared(other)), true);
  assert.equal(existsSync(claude(other)), false);
});

test("restore updates shared data only once and preserves managed directory links", {skip: process.platform === "win32"}, t => {
  const { home, repo, shared, claude, other, put, save, restore } = fixture(t);
  mkdirSync(dirname(dirname(claude(home))), { recursive: true });
  symlinkSync(dirname(shared(home)), dirname(claude(home)), "dir");
  save();
  restore();
  put(shared(other), "new");
  syncProfile("export", { home: other, repo });
  syncProfile("restore", { home, repo });
  assert.equal(readFileSync(claude(home), "utf8"), "new");
  put(shared(home), "still linked");
  assert.equal(readFileSync(claude(home), "utf8"), "still linked");
});

test("a linked project outside managed skill directories is never replaced", {skip: process.platform === "win32"}, t => {
  const { home, repo, shared, other, stored, put, save } = fixture(t);
  save();
  const project = join(other, "external", "SKILL.md");
  put(project, "v1");
  mkdirSync(dirname(dirname(shared(other))), { recursive: true });
  symlinkSync(dirname(project), dirname(shared(other)), "dir");
  syncProfile("restore", { home: other, repo });
  put(shared(home), "v2");
  save();
  assert.equal(readFileSync(stored, "utf8"), "v2");
  assert.throws(() => syncProfile("restore", { home: other, repo }), /Conflicting/);
  assert.equal(readFileSync(project, "utf8"), "v1");
});
