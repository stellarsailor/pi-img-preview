import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { resolvePreviewPath } from "../src/finder.js";
import { createImageLoader } from "../src/image.js";
import { encoded } from "./helpers.js";

let home: string, broken: string, actual: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "pi-img-preview-finder-"));
  broken = join(home, "Library/Mobile Documents/comappleCloudDocs/Downloads/photo.jpg");
  actual = join(home, "Library/Mobile Documents/com~apple~CloudDocs/Downloads/photo.jpg");
  await mkdir(dirname(actual), { recursive: true });
  await writeFile(actual, "synthetic fixture");
});
afterEach(async () => { await rm(home, { recursive: true, force: true }); });

describe("preview-only path recovery", () => {
  it("recovers a missing iCloud path only when the corrected file exists", async () => {
    expect(await resolvePreviewPath(broken, home)).toBe(actual);
    expect(await resolvePreviewPath(actual, home)).toBe(actual);
    const missing = broken.replace("photo.jpg", "missing.jpg");
    expect(await resolvePreviewPath(missing, home)).toBe(missing);
  });

  it("decodes a real image through the recovered path", async () => {
    await writeFile(actual, encoded("jpeg"));
    const loader = createImageLoader([30, 30, 30]);
    try {
      expect(await loader.load(await resolvePreviewPath(broken, home))).toMatchObject({ width: 2, height: 2 });
    } finally { await loader.dispose(); }
  });

  it("never redirects an existing original path, even if it is a directory", async () => {
    await mkdir(dirname(broken), { recursive: true });
    await writeFile(broken, "a different original");
    expect(await resolvePreviewPath(broken, home)).toBe(broken);
    await rm(broken);
    await mkdir(broken);
    expect(await resolvePreviewPath(broken, home)).toBe(broken);
  });

  it("does not redirect a dangling original symlink or traverse outside iCloud", async () => {
    await mkdir(dirname(broken), { recursive: true });
    await symlink(join(home, "missing-target"), broken);
    expect(await resolvePreviewPath(broken, home)).toBe(broken);
    const traversal = broken.replace("Downloads/photo.jpg", "../outside.jpg");
    await writeFile(join(home, "Library/Mobile Documents/outside.jpg"), "unrelated fixture");
    expect(await resolvePreviewPath(traversal, home)).toBe(traversal);
  });

  it("does not guess unrelated paths, other users' homes, or corrected directories", async () => {
    const unrelated = join(home, "Downloads/comappleCloudDocs/photo.jpg");
    expect(await resolvePreviewPath(unrelated, home)).toBe(unrelated);
    expect(await resolvePreviewPath(broken, join(home, "another-user"))).toBe(broken);
    await rm(actual);
    await mkdir(actual);
    expect(await resolvePreviewPath(broken, home)).toBe(broken);
  });

  it("tries stripping sentence punctuation only when the literal path is absent", async () => {
    const literal = `${actual},`;
    expect(await resolvePreviewPath(literal, home)).toBe(actual);
    expect(await resolvePreviewPath(`${actual}?!`, home)).toBe(actual);
    await writeFile(literal, "a file whose name ends in a comma");
    expect(await resolvePreviewPath(literal, home)).toBe(literal);
    await rm(literal);
    await symlink(join(home, "missing-target"), literal);
    expect(await resolvePreviewPath(literal, home)).toBe(literal);
  });

  it("preserves literal punctuation when trying both iCloud spellings", async () => {
    await writeFile(`${actual},`, "a different corrected file");
    expect(await resolvePreviewPath(`${broken},`, home)).toBe(`${actual},`);
    expect(await resolvePreviewPath(`${broken}.`, home)).toBe(actual);
    for (const name of ['a "quoted" photo.jpg', '"quoted" photo.jpg', "Someone's friend's photo.jpg"]) {
      const target = actual.replace("photo.jpg", name);
      await writeFile(target, "synthetic fixture");
      expect(await resolvePreviewPath(broken.replace("photo.jpg", name), home)).toBe(target);
    }
  });
});
