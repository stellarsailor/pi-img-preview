import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LIMITS } from "./config.js";

const IMAGE_NAME = /\.(?:png|jpe?g|webp|gif)([.,!?;:)\]}]*)$/i;
const EXPLICIT_PATH = /^(?:\/|\.{1,2}\/|~\/|file:\/\/|[^\s:]+\/)/i;
const SCHEME = /^[a-z][\w+.-]*:/i;
const FLAG_OR_KEY_VALUE = /^(?:--?[a-z0-9][\w-]*|[a-z_][\w-]*)=(.+)$/i;
const DELIMITERS: Record<string, string> = { "(": ")", "[": "]", "<": ">" };

interface MarkdownLink {
  start: number;
  end: number;
  target: string;
}

export function withoutImagePunctuation(path: string): string | undefined {
  const punctuation = IMAGE_NAME.exec(path)?.[1];
  return punctuation ? path.slice(0, -punctuation.length) : undefined;
}

function unwrapOuterDelimiter(value: string): string | undefined {
  const open = value[0];
  const close = open ? DELIMITERS[open] : undefined;
  if (!close) return undefined;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === open) {
      depth++;
    } else if (ch === close) {
      depth--;
      if (depth === 0) {
        return /^[.,!?;:]*$/.test(value.slice(i + 1)) ? value.slice(1, i) : undefined;
      }
    }
  }
  return undefined;
}

function unwrapToken(input: string): string {
  let value = input;
  let strippedFlag = false;
  while (true) {
    if (value.startsWith("@")) {
      value = value.slice(1);
      continue;
    }
    const unwrapped = unwrapOuterDelimiter(value);
    if (unwrapped !== undefined) {
      value = unwrapped;
      continue;
    }
    if (!strippedFlag) {
      const assigned = FLAG_OR_KEY_VALUE.exec(value)?.[1];
      if (assigned !== undefined) {
        value = assigned;
        strippedFlag = true;
        continue;
      }
    }
    return value;
  }
}

function isMarkdownTarget(target: string): boolean {
  return Boolean(target) && (SCHEME.test(target) || IMAGE_NAME.test(target) || EXPLICIT_PATH.test(target));
}

function findMarkdownLinks(line: string): MarkdownLink[] {
  const links: MarkdownLink[] = [];
  for (let i = 0; i < line.length; i++) {
    const start = i;
    let bracketOpen = -1;
    if (line[i] === "!" && line[i + 1] === "[") {
      bracketOpen = i + 1;
    } else if (line[i] === "[") {
      bracketOpen = i;
    } else {
      continue;
    }

    let closeBracket = -1;
    for (let j = bracketOpen + 1; j < line.length; j++) {
      const ch = line[j]!;
      if (ch === "\\" && j + 1 < line.length) {
        j++;
        continue;
      }
      if (ch === "\r" || ch === "\n" || ch === "[") break;
      if (ch === "]") {
        closeBracket = j;
        break;
      }
    }
    if (closeBracket === -1 || line[closeBracket + 1] !== "(") continue;

    let pos = closeBracket + 2;
    while (pos < line.length && (line[pos] === " " || line[pos] === "\t")) pos++;

    let target = "";
    let end = -1;

    if (line[pos] === "<") {
      for (let j = pos + 1; j < line.length; j++) {
        if (line[j] === "\\" && j + 1 < line.length && (line[j + 1] === "<" || line[j + 1] === ">")) {
          j++;
          continue;
        }
        if (line[j] === ">") {
          const rawTarget = line.slice(pos + 1, j).replace(/\\([<>])/g, "$1");
          let k = j + 1;
          while (k < line.length && (line[k] === " " || line[k] === "\t")) k++;
          if (k < line.length && (line[k] === '"' || line[k] === "'")) {
            const q = line[k++]!;
            while (k < line.length && line[k] !== q) {
              if (line[k] === "\\") k++;
              k++;
            }
            if (k < line.length && line[k] === q) {
              k++;
              while (k < line.length && (line[k] === " " || line[k] === "\t")) k++;
            }
          }
          if (k < line.length && line[k] === ")") {
            target = rawTarget;
            end = k + 1;
          }
          break;
        }
      }
    } else {
      let depth = 0;
      for (let j = pos; j < line.length; j++) {
        const ch = line[j]!;
        if (ch === "\\" && j + 1 < line.length &&
            (line[j + 1] === "(" || line[j + 1] === ")" || line[j + 1] === " ")) {
          j++;
          continue;
        }
        if (depth === 0 && (ch === '"' || ch === "'") && j > pos && (line[j - 1] === " " || line[j - 1] === "\t")) {
          let k = j + 1;
          while (k < line.length && line[k] !== ch) {
            if (line[k] === "\\") k++;
            k++;
          }
          if (k < line.length && line[k] === ch) {
            k++;
            while (k < line.length && (line[k] === " " || line[k] === "\t")) k++;
            if (k < line.length && line[k] === ")") {
              target = line.slice(pos, j).trimEnd().replace(/\\([() ])/g, "$1");
              end = k + 1;
              break;
            }
          }
        }
        if (ch === "(") {
          depth++;
        } else if (ch === ")") {
          if (depth === 0) {
            target = line.slice(pos, j).trimEnd().replace(/\\([() ])/g, "$1");
            end = j + 1;
            break;
          }
          depth--;
        }
      }
    }

    if (end !== -1 && isMarkdownTarget(target)) {
      links.push({ start, end, target });
      i = end - 1;
    }
  }
  return links;
}

function words(line: string): string[] {
  const tokens: string[] = [];
  let token = "", quote = "", quoted = false, split = 0;
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (char === "\\" && quote !== "'" && i + 1 < line.length &&
        (!quote || /["\\$`]/.test(line[i + 1]!))) {
      token += line[++i];
    } else if (quote) {
      if (char !== quote) {
        token += char;
        continue;
      }
      quote = "";
      const next = i + (line[i + 1] === "@" ? 2 : 1);
      const adjacent = /['"`]/.test(line[next] ?? "");
      // Split only at a quote boundary between complete image names, not shell path fragments.
      if (split && (adjacent || /^[.,!?;:)\]}]*(?:\s|$)/.test(line.slice(i + 1)))) {
        const suffix = token.slice(split);
        if (IMAGE_NAME.test(suffix)) {
          tokens.push(token.slice(0, split));
          token = suffix;
          split = 0;
        }
      }
      if (!split && adjacent && IMAGE_NAME.test(token)) split = token.length;
    } else if (char === '"' || char === "`" || (char === "'" &&
        (!token || token === "@" || token.endsWith("/") || token.endsWith("=") ||
          token.endsWith("=@") || /^[(\[<]+@?$/.test(token) || quoted))) {
      // An apostrophe inside an unquoted word is literal, not the start of a quote.
      quote = char;
      quoted = true;
    } else if (/\s/.test(char)) {
      if (token) tokens.push(token);
      token = "";
      quoted = false;
      split = 0;
    } else {
      token += char;
    }
  }
  // Ignore an unfinished quote, but keep the complete path before it.
  const complete = quote ? token.slice(0, split) : token;
  if (complete) tokens.push(complete);
  return tokens;
}

export function detectImagePaths(text: string, cwd: string, home: string = homedir()): string[] {
  if (text.length > LIMITS.editorChars) return [];
  const paths = new Set<string>();
  const add = (input: string) => {
    let candidate = input.startsWith("@") ? input.slice(1) : input;
    if (!candidate || /\p{Cc}/u.test(candidate)) return;
    if (SCHEME.test(candidate)) {
      if (!/^file:\/\//i.test(candidate)) return;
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
    if (!trimmed) continue;

    const markdownLinks = findMarkdownLinks(trimmed);
    if (markdownLinks.length > 0) {
      let cursor = 0;
      for (const link of markdownLinks) {
        if (link.start > cursor) {
          for (const token of words(trimmed.slice(cursor, link.start))) {
            add(unwrapToken(token));
            if (paths.size >= LIMITS.candidates) return [...paths];
          }
        }
        add(link.target);
        if (paths.size >= LIMITS.candidates) return [...paths];
        cursor = link.end;
      }
      if (cursor < trimmed.length) {
        for (const token of words(trimmed.slice(cursor))) {
          add(unwrapToken(token));
          if (paths.size >= LIMITS.candidates) return [...paths];
        }
      }
      continue;
    }

    const tokens = words(trimmed);
    // Pi pastes copied Finder files as unquoted, newline-separated absolute paths.
    const raw = trimmed.replace(/^@/, "");
    const unwrappedRaw = unwrapOuterDelimiter(raw) ?? raw;
    // shortcut: a fully quoted directory segment is parsed as shell syntax, not a literal quote-named directory.
    const finderPath = unwrappedRaw.startsWith("/") && !unwrappedRaw.includes("\\") &&
      !/\/(["'`])[^"'`]*\1(?:\/|$)/.test(unwrappedRaw);
    const firstTokenIsFlag = tokens.length > 1 && FLAG_OR_KEY_VALUE.test(tokens[0]!);
    const rawPath = !firstTokenIsFlag && EXPLICIT_PATH.test(unwrappedRaw) && IMAGE_NAME.test(unwrappedRaw) &&
      tokens.filter((token) => IMAGE_NAME.test(unwrapToken(token))).length <= 1 &&
      !tokens.slice(1).some((token) => /^@?(?:\/|\.{1,2}\/|~\/|file:\/\/)/i.test(unwrapToken(token))) &&
      (finderPath || !/["'`\\]/.test(unwrappedRaw));
    for (const candidate of rawPath ? [unwrappedRaw] : tokens) {
      add(unwrapToken(candidate));
      if (paths.size >= LIMITS.candidates) return [...paths];
    }
  }
  return [...paths];
}
