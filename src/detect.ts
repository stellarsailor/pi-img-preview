import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LIMITS } from "./config.js";

const IMAGE_NAME = /\.(?:png|jpe?g|webp|gif)([.,!?;:)\]}]*)$/i;
const EXPLICIT_PATH = /^(?:\/|\.{1,2}\/|~\/|file:\/\/|[^\s:]+\/)/;

export function withoutImagePunctuation(path: string): string | undefined {
  const punctuation = IMAGE_NAME.exec(path)?.[1];
  return punctuation ? path.slice(0, -punctuation.length) : undefined;
}

function words(line: string): string[] {
  const tokens: string[] = [];
  let token = "", quote = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (char === "\\" && quote !== "'" && i + 1 < line.length &&
        (!quote || /["\\$`]/.test(line[i + 1]!))) {
      token += line[++i];
    } else if (quote) {
      if (char === quote) quote = "";
      else token += char;
    } else if (char === '"' || char === "`" || (char === "'" &&
        (!token || token === "@" || token.endsWith("/") || quoted))) {
      // An apostrophe inside an unquoted word is literal, not the start of a quote.
      quote = char;
      quoted = true;
    } else if (/\s/.test(char)) {
      if (token) tokens.push(token);
      token = "";
      quoted = false;
    } else {
      token += char;
    }
  }
  // A half-typed quoted path is not a file reference yet.
  if (token && !quote) tokens.push(token);
  return tokens;
}

export function detectImagePaths(text: string, cwd: string, home: string = homedir()): string[] {
  if (text.length > LIMITS.editorChars) return [];
  const paths = new Set<string>();
  const add = (input: string) => {
    let candidate = input.startsWith("@") ? input.slice(1) : input;
    if (!candidate || /\p{Cc}/u.test(candidate)) return;
    if (/^[a-z][\w+.-]*:/i.test(candidate)) {
      if (!candidate.startsWith("file://")) return;
      try { candidate = fileURLToPath(candidate); } catch { return; }
    } else if (!IMAGE_NAME.test(candidate) && !EXPLICIT_PATH.test(candidate)) {
      return;
    }
    if (/\p{Cc}/u.test(candidate)) return;
    if (candidate.startsWith("~/")) candidate = resolve(home, candidate.slice(2));
    paths.add(isAbsolute(candidate) ? candidate : resolve(cwd, candidate));
  };

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    const tokens = words(trimmed);
    // Pi pastes copied Finder files as unquoted, newline-separated absolute paths.
    const raw = trimmed.replace(/^@/, "");
    // shortcut: a fully quoted directory segment is parsed as shell syntax, not a literal quote-named directory.
    const finderPath = raw.startsWith("/") && !raw.includes("\\") &&
      !/\/(["'`])[^"'`]*\1(?:\/|$)/.test(raw);
    const rawPath = EXPLICIT_PATH.test(raw) && IMAGE_NAME.test(raw) &&
      tokens.filter((token) => IMAGE_NAME.test(token)).length <= 1 &&
      !tokens.slice(1).some((token) => /^@?(?:\/|\.{1,2}\/|~\/|file:\/\/)/.test(token)) &&
      (finderPath || !/["'`\\]/.test(raw));
    for (const candidate of rawPath ? [raw] : tokens) {
      add(candidate);
      if (paths.size >= LIMITS.candidates) return [...paths];
    }
  }
  return [...paths];
}
