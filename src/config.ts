export type RGB = readonly [number, number, number];
export type ColorMode = "truecolor" | "256";

export const LIMITS = Object.freeze({
  // Decoded rasters are clamped to this many pixels per axis. The widget resamples them to
  // whatever the terminal can show, so this only has to out-resolve a wide terminal.
  sourceEdge: 1024,
  images: 4,
  pollMs: 300,
  fileBytes: 10 * 1024 * 1024,
  pixels: 16_000_000,
  // Each decoded raster can use up to 4 MiB.
  cacheEntries: 8,
  candidates: 32,
  editorChars: 64 * 1024,
  decodeMs: 5_000,
});

export interface Config {
  colorMode: ColorMode;
  background: RGB;
  enabled: boolean;
}

export function detectColorMode(env: NodeJS.ProcessEnv = process.env): ColorMode {
  const override = env.PI_IMG_PREVIEW_COLOR ?? "auto";
  if (override === "truecolor" || override === "256") return override;
  if (override !== "auto") throw new Error("PI_IMG_PREVIEW_COLOR must be auto, truecolor, or 256");
  if (env.PI_TRUE_COLOR === "1") return "truecolor";
  if (env.PI_TRUE_COLOR === "0") return "256";

  const term = env.TERM?.toLowerCase() ?? "";
  const program = env.TERM_PROGRAM?.toLowerCase() ?? "";
  if (program === "apple_terminal") return "256";
  const hint = /^(truecolor|24bit)$/i.test(env.COLORTERM ?? "") || term.endsWith("-direct");
  // Outer-terminal hints alone do not prove a multiplexer forwards truecolor.
  if (env.TMUX || /^(screen|tmux)/.test(term)) return hint ? "truecolor" : "256";
  if (hint || program === "vscode" || program === "wezterm" || program === "ghostty" ||
      program === "kitty" || program === "iterm.app" || env.WT_SESSION) return "truecolor";
  return "256";
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const background = env.PI_IMG_PREVIEW_BACKGROUND ?? "#1e1e1e";
  if (!/^#[\da-f]{6}$/i.test(background)) {
    throw new Error("PI_IMG_PREVIEW_BACKGROUND must be a #RRGGBB color");
  }
  return {
    colorMode: detectColorMode(env),
    background: [parseInt(background.slice(1, 3), 16), parseInt(background.slice(3, 5), 16), parseInt(background.slice(5, 7), 16)],
    enabled: env.NO_COLOR === undefined && env.TERM !== "dumb",
  };
}
