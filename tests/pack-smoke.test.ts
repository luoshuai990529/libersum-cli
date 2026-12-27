import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const execFileAsync = promisify(execFile);

test("npm package contains the built binary and excludes source files", async () => {
  const result = await execFileAsync("npm", ["pack", "--dry-run", "--json"], {
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
    maxBuffer: 4 * 1024 * 1024,
  });
  const report = JSON.parse(result.stdout)[0] as { version: string; files: Array<{ path: string }> };
  const files = report.files.map((file) => file.path);
  const packageJson = JSON.parse(
    await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
  ) as { version: string; bin?: Record<string, string> };

  assert.equal(files.includes("dist/cli.js"), true);
  for (const module of ["commands", "files", "profile"]) {
    assert.ok(files.includes(`dist/sync/${module}.js`));
  }
  const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist/cli.js");
  const { stdout } = await execFileAsync(process.execPath, [cli, "--version"]);
  assert.equal(stdout.trim(), packageJson.version);
  assert.equal(report.version, packageJson.version);
  assert.equal(files.some(file => /^(?:skills(?:\.lock)?\.json|variants\/|sync-state\.json)/.test(file)), false);
  assert.equal(files.includes("README.md"), true);
  assert.equal(packageJson.bin?.["libersum-cli"], "dist/cli.js");
  assert.equal(files.includes("skills/analyze-project-architecture/SKILL.md"), true);
  assert.equal(files.includes("skills/prepare-pr-mr/SKILL.md"), true);
  assert.equal(files.includes("skills/roguelike-game-design/SKILL.md"), true);
  assert.equal(files.includes("skills/wechat-article-compliance-review/SKILL.md"), true);
  assert.equal(files.includes("skills/wechat-article-compliance-review/references/policy-baseline.md"), true);
  for (const resource of ["SKILL.md", "assets/avatar.png", "assets/template-cards.html", "assets/template-wechat.html", "scripts/prepare.py", "scripts/render.cjs", "references/brand.md", "references/wechat.md", "references/cards.md"]) {
    assert.equal(files.includes(`skills/libersum99-social-publishing/${resource}`), true, resource);
  }
  assert.equal(files.some((file) => file.startsWith("src/")), false);
  assert.equal(files.some((file) => file.startsWith("tests/")), false);
  assert.equal(files.some((file) => file.startsWith("docs/")), false);
});
