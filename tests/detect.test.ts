import { describe, expect, it } from "vitest";
import { LIMITS } from "../src/config.js";
import { detectImagePaths } from "../src/detect.js";

const detect = (text: string) => detectImagePaths(text, "/work", "/home/test");

describe("local path detection", () => {
  it("recognizes Pi clipboard paths and newline-separated raw Finder paths", () => {
    expect(detect("Explain /tmp/pi-clipboard-123.png please")).toEqual(["/tmp/pi-clipboard-123.png"]);
    expect(detect("/tmp/My photo 1.png\n/tmp/Another photo.JPG")).toEqual(["/tmp/My photo 1.png", "/tmp/Another photo.JPG"]);
    expect(detect("/tmp/Someone's photo.png")).toEqual(["/tmp/Someone's photo.png"]);
    expect(detect("/Users/test/Library/Mobile Documents/com~apple~CloudDocs/Downloads/photo.jpg")).toEqual([
      "/Users/test/Library/Mobile Documents/com~apple~CloudDocs/Downloads/photo.jpg",
    ]);
    expect(detect("/tmp/first.png /tmp/second.png")).toEqual(["/tmp/first.png", "/tmp/second.png"]);
  });

  it("keeps literal quote characters in unquoted whole-line Finder paths", () => {
    const root = "/Users/test/Pictures/";
    for (const name of ['a "quoted" photo.jpg', '"quoted" photo.jpg', "Someone's friend's photo.jpg", 'a"q".png']) {
      expect(detect(root + name)).toEqual([root + name]);
    }
    expect(detect('/tmp/"shell quoted photo.jpg"')).toEqual(['/tmp/shell quoted photo.jpg']);
    expect(detect('/tmp/"quoted folder"/photo.jpg')).toEqual(['/tmp/quoted folder/photo.jpg']);
    expect(detect('/tmp/a\\ b.jpg')).toEqual(['/tmp/a b.jpg']);
    expect(detect('/tmp/first.jpg /tmp/second.jpg')).toEqual(['/tmp/first.jpg', '/tmp/second.jpg']);
    expect(detect('/tmp/first.jpg second.jpg')).toEqual(['/tmp/first.jpg', '/work/second.jpg']);
  });

  it("handles the path shapes Linux terminals and file managers insert", () => {
    expect(detect("'/home/test/Pictures/Screenshot from 2026-01-02.png'")).toEqual([
      "/home/test/Pictures/Screenshot from 2026-01-02.png",
    ]);
    expect(detect("/home/test/Pictures/Screenshot\\ from\\ 2026-01-02.png")).toEqual([
      "/home/test/Pictures/Screenshot from 2026-01-02.png",
    ]);
    expect(detect("file:///home/test/Pictures/Screenshot%20from.png")).toEqual(["/home/test/Pictures/Screenshot from.png"]);
    expect(detect("'/home/test/a b.png' '/home/test/c d.jpg'")).toEqual(["/home/test/a b.png", "/home/test/c d.jpg"]);
    expect(detect("compare '/home/test/a b.png' and note")).toEqual(["/home/test/a b.png"]);
  });

  it("supports quoted, shell-escaped, and dropped paths without evaluating shell syntax", () => {
    expect(detect('"/tmp/My photo.png" \'/tmp/Other photo.jpeg\'')).toEqual(["/tmp/My photo.png", "/tmp/Other photo.jpeg"]);
    expect(detect(String.raw`/tmp/My\ photo\ \(1\).png`)).toEqual(["/tmp/My photo (1).png"]);
    expect(detect(String.raw`"/tmp/A \"quote\".png"`)).toEqual(['/tmp/A "quote".png']);
    expect(detect(String.raw`'/tmp/it'\''s.png'`)).toEqual(["/tmp/it's.png"]);
    expect(detect('`./picture.webp`')).toEqual(["/work/picture.webp"]);
    expect(detect('"/tmp/unfinished.png')).toEqual([]);
  });

  it("separates adjacent quoted image paths without requiring spaces", () => {
    expect(detect("'/tmp/first photo.webp''/tmp/second photo.jpg'")).toEqual([
      "/tmp/first photo.webp", "/tmp/second photo.jpg",
    ]);
    expect(detect(`Compare @'./first.png'@"./second.webp"\`./third.gif\`.`)).toEqual([
      "/work/first.png", "/work/second.webp", "/work/third.gif.",
    ]);
    expect(detect("'./first.png''./unfinished.webp")).toEqual(["/work/first.png"]);
    expect(detect(String.raw`'/tmp/first.png''/tmp/it'\''s.jpg'`)).toEqual(["/tmp/first.png", "/tmp/it's.jpg"]);
  });

  it("keeps adjacent quote fragments together when they are not two image paths", () => {
    expect(detect("'./image.png''-copy.jpg'.backup.png")).toEqual(["/work/image.png-copy.jpg.backup.png"]);
    expect(detect("'./image.png'' backup'")).toEqual(["/work/image.png backup"]);
    expect(detect("'/tmp/dir.png''/photos'/photo.jpg")).toEqual(["/tmp/dir.png/photos/photo.jpg"]);
    expect(detect(String.raw`'/tmp/it'\''s.png''/tmp/second.jpg'`)).toEqual(["/tmp/it's.png", "/tmp/second.jpg"]);
  });

  it("quotes and deduplicates paths across CRLF-separated lines", () => {
    const text = '  @"/tmp/My photo.png" /tmp/a.png\r\n\t/tmp/My photo.png  \r\n`./last.webp`';
    expect(detect(text)).toEqual(["/tmp/My photo.png", "/tmp/a.png", "/work/last.webp"]);
  });

  it("recognizes paths in prose with apostrophes and preserves literal punctuation for lookup", () => {
    expect(detect("What's in ./photo.png")).toEqual(["/work/photo.png"]);
    expect(detect("Compare the files' ./photo.png, then other.jpg.")).toEqual(["/work/photo.png,", "/work/other.jpg."]);
    expect(detect(`We’re comparing '/tmp/one photo.png' and @"./two photos.webp".`)).toEqual([
      "/tmp/one photo.png", "/work/two photos.webp.",
    ]);
    expect(detect("/tmp/'quoted folder'/photo.png")).toEqual(["/tmp/quoted folder/photo.png"]);
  });

  it("normalizes @ references, relative paths, home paths, and local file URLs", () => {
    expect(detect('@"./my image.png" ~/photo.gif ../image.webp image.jpeg')).toEqual([
      "/work/my image.png", "/home/test/photo.gif", "/image.webp", "/work/image.jpeg",
    ]);
    expect(detect("file:///tmp/My%20photo.png file://localhost/tmp/other.png")).toEqual(["/tmp/My photo.png", "/tmp/other.png"]);
    expect(detect("FILE:///tmp/My%20photo.png File://LOCALHOST/tmp/other.png")).toEqual(["/tmp/My photo.png", "/tmp/other.png"]);
    expect(detect("FILE:///tmp/My photo.png")).toEqual(["/tmp/My photo.png"]);
    expect(detect("/tmp/first.png FILE:///tmp/extensionless")).toEqual(["/tmp/first.png", "/tmp/extensionless"]);
    expect(detect("./extensionless /tmp/image.data")).toEqual(["/work/extensionless", "/tmp/image.data"]);
  });

  it("deduplicates paths, limits candidates, and rejects remote URLs and control characters", () => {
    expect(detect("a.png ./a.png @a.png")).toEqual(["/work/a.png"]);
    expect(detect("https://example.com/a.png HTTPS://example.com/b.png file://remote/tmp/a.png FILE://remote/tmp/b.png data:image/png;base64,AAAA")).toEqual([]);
    expect(detect("file:///tmp/a%00.png /tmp/a\u001b.png")).toEqual([]);
    expect(detect("a".repeat(LIMITS.editorChars + 1))).toEqual([]);
    expect(detect(Array.from({ length: 100 }, (_, n) => `${n}.png`).join(" "))).toHaveLength(LIMITS.candidates);
    expect(detect("No local images here")).toEqual([]);
  });

  it("extracts local image paths from Markdown images and links", () => {
    expect(detect("![alt text](./screenshot.png)")).toEqual(["/work/screenshot.png"]);
    expect(detect("![caption](/tmp/My photo.png)")).toEqual(["/tmp/My photo.png"]);
    expect(detect('![alt](./shot.png "Optional title")')).toEqual(["/work/shot.png"]);
    expect(detect("![alt](./shot.png 'Single quoted title')")).toEqual(["/work/shot.png"]);
    expect(detect("![alt](</tmp/My photo (1).png>)")).toEqual(["/tmp/My photo (1).png"]);
    expect(detect('![alt](</tmp/My photo (1).png> "Optional title")')).toEqual(["/tmp/My photo (1).png"]);
    expect(detect("[diagram](../arch.webp)")).toEqual(["/arch.webp"]);
    expect(detect("[see](file:///tmp/a.png)")).toEqual(["/tmp/a.png"]);
    expect(detect("![alt](./photo(1).png)")).toEqual(["/work/photo(1).png"]);
    expect(detect('![alt](./photo(1).png "figure (1)")')).toEqual(["/work/photo(1).png"]);
    expect(detect("![alt](/tmp/Someone's photo.png)")).toEqual(["/tmp/Someone's photo.png"]);
    expect(detect("![](./empty-alt.png)")).toEqual(["/work/empty-alt.png"]);
    expect(detect("Compare /tmp/first.png and ![second](./second.png) and [third](../third.webp)")).toEqual([
      "/tmp/first.png", "/work/second.png", "/third.webp",
    ]);
    expect(detect("![alt](https://example.com/a.png) [link](https://example.com/b.jpg)")).toEqual([]);
    expect(detect("![remote](https://example.com/a.png) and ![local](./local.png)")).toEqual(["/work/local.png"]);
  });

  it("unwraps parenthesized and bracketed prose paths without corrupting filenames with parentheses", () => {
    expect(detect("(/tmp/a.png)")).toEqual(["/tmp/a.png"]);
    expect(detect("(./shot.png)")).toEqual(["/work/shot.png"]);
    expect(detect("[./shot.png]")).toEqual(["/work/shot.png"]);
    expect(detect("</tmp/a.png>")).toEqual(["/tmp/a.png"]);
    expect(detect("<file:///tmp/a.png>")).toEqual(["/tmp/a.png"]);
    expect(detect("See (/tmp/a.png), [./shot.png], and <file:///tmp/b.png>.")).toEqual([
      "/tmp/a.png", "/work/shot.png", "/tmp/b.png",
    ]);
    expect(detect('("/tmp/My photo.png") (\'/tmp/Other photo.png\')')).toEqual([
      "/tmp/My photo.png", "/tmp/Other photo.png",
    ]);
    expect(detect("./foo(1).png")).toEqual(["/work/foo(1).png"]);
    expect(detect("(./foo(1).png)")).toEqual(["/work/foo(1).png"]);
    expect(detect("/Users/test/Pictures/photo (1).png")).toEqual(["/Users/test/Pictures/photo (1).png"]);
    expect(detect("(draft).png")).toEqual(["/work/(draft).png"]);
    expect(detect("(https://example.com/a.png) <https://example.com/b.png>")).toEqual([]);
  });

  it("extracts paths from CLI flag and key=value assignments without matching remote URLs", () => {
    expect(detect("--image=/tmp/a.png")).toEqual(["/tmp/a.png"]);
    expect(detect("--file=./shot.png")).toEqual(["/work/shot.png"]);
    expect(detect("-f=/tmp/a.png")).toEqual(["/tmp/a.png"]);
    expect(detect('src="/tmp/My photo.png"')).toEqual(["/tmp/My photo.png"]);
    expect(detect("path='./a.png'")).toEqual(["/work/a.png"]);
    expect(detect("path='./My photo.png'")).toEqual(["/work/My photo.png"]);
    expect(detect("img=/tmp/a.png")).toEqual(["/tmp/a.png"]);
    expect(detect('--image="/tmp/My photo.png" --other=\'/tmp/Second photo.jpg\'')).toEqual([
      "/tmp/My photo.png", "/tmp/Second photo.jpg",
    ]);
    expect(detect("IMG_PATH=~/photo.png --url=file:///tmp/a.png")).toEqual([
      "/home/test/photo.png", "/tmp/a.png",
    ]);
    expect(detect("--first=/tmp/extensionless --second=/tmp/a.png")).toEqual([
      "/tmp/extensionless", "/tmp/a.png",
    ]);
    expect(detect('https://example.com/?a=b.png src="https://example.com/a.png" --image=https://example.com/?a=b.png')).toEqual([]);
  });
});
