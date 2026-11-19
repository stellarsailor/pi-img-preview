import { lstat, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { withoutImagePunctuation } from "./detect.js";

export async function resolvePreviewPath(path: string, home: string = homedir()): Promise<string> {
  const directory = join(home, "Library/Mobile Documents");
  const prefix = `${join(directory, "comappleCloudDocs")}/`;
  const suffix = path.slice(prefix.length);
  const finderPath = path.startsWith(prefix) && !suffix.split("/").includes("..");
  const plain = withoutImagePunctuation(path);
  if (!finderPath && !plain) return path;

  try {
    await lstat(path);
    return path;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return path;
  }

  if (finderPath) {
    // shortcut: recover only this observed iCloud spelling; fix the upstream input loss when reproducible.
    const corrected = join(directory, "com~apple~CloudDocs", suffix);
    try {
      if ((await stat(corrected)).isFile()) return corrected;
    } catch { /* The corrected spelling is not usable. */ }
  }
  return plain ? resolvePreviewPath(plain, home) : path;
}
