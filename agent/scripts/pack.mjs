// Packs both packages the way a release publishes them: as files that install
// straight from a URL, with the agent pointing at the SDK beside it.
//
//   node scripts/pack.mjs <url the files will be served from> <folder>
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Returns the file names, SDK first. Run `npm run build` before this. */
export function pack(base, folder) {
  const out = resolve(folder);
  mkdirSync(out, { recursive: true });
  const copy = mkdtempSync(join(tmpdir(), "handpenny-pack-"));
  try {
    const files = {};
    for (const name of ["sdk", "agent"]) {
      const to = join(copy, name);
      const from = join(root, "packages", name);
      cpSync(join(from, "dist"), join(to, "dist"), { recursive: true });
      cpSync(join(from, "src"), join(to, "src"), { recursive: true });
      cpSync(join(from, "README.md"), join(to, "README.md"));
      cpSync(join(root, "LICENSE"), join(to, "LICENSE"));
      const about = JSON.parse(readFileSync(join(from, "package.json"), "utf8"));
      if (name === "agent") about.dependencies["@handpenny/sdk"] = `${base}/${files.sdk}`;
      writeFileSync(join(to, "package.json"), `${JSON.stringify(about, null, 2)}\n`);
      const said = execSync(`npm pack --json --pack-destination "${out}"`, {
        cwd: to,
        encoding: "utf8",
      });
      files[name] = JSON.parse(said)[0].filename;
    }
    return [files.sdk, files.agent];
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base, folder] = process.argv.slice(2);
  if (!base || !folder) throw new Error("usage: node scripts/pack.mjs <url> <folder>");
  for (const file of pack(base, folder)) console.log(join(folder, file));
}
