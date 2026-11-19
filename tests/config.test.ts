import { describe, expect, it } from "vitest";
import { detectColorMode, readConfig } from "../src/config.js";

describe("terminal configuration", () => {
  it("does not infer truecolor support solely from TERM=xterm-256color", () => {
    expect(detectColorMode({ TERM: "xterm-256color" })).toBe("256");
    expect(detectColorMode({ TERM: "xterm-256color", TERM_PROGRAM: "vscode" })).toBe("truecolor");
    expect(detectColorMode({ TERM: "xterm-256color", COLORTERM: "truecolor" })).toBe("truecolor");
    expect(detectColorMode({ TERM: "xterm-direct" })).toBe("truecolor");
    expect(detectColorMode({ TERM_PROGRAM: "Apple_Terminal", COLORTERM: "truecolor" })).toBe("256");
  });

  it("is conservative through multiplexers and offers explicit overrides", () => {
    expect(detectColorMode({ TERM_PROGRAM: "vscode", TMUX: "yes" })).toBe("256");
    expect(detectColorMode({ TERM: "screen-256color", TERM_PROGRAM: "vscode" })).toBe("256");
    expect(detectColorMode({ TMUX: "yes", COLORTERM: "24bit" })).toBe("truecolor");
    expect(detectColorMode({ TERM_PROGRAM: "Apple_Terminal", PI_IMG_PREVIEW_COLOR: "truecolor" })).toBe("truecolor");
    expect(detectColorMode({ COLORTERM: "truecolor", PI_IMG_PREVIEW_COLOR: "256" })).toBe("256");
    expect(detectColorMode({ PI_TRUE_COLOR: "0", TERM_PROGRAM: "vscode" })).toBe("256");
    expect(detectColorMode({ PI_TRUE_COLOR: "1" })).toBe("truecolor");
    expect(detectColorMode({ PI_TRUE_COLOR: "0", PI_IMG_PREVIEW_COLOR: "truecolor" })).toBe("truecolor");
  });

  it("validates colors and honors NO_COLOR and dumb terminals", () => {
    expect(readConfig({}).background).toEqual([30, 30, 30]);
    expect(readConfig({ PI_IMG_PREVIEW_BACKGROUND: "#aAbBcC" }).background).toEqual([170, 187, 204]);
    expect(readConfig({ NO_COLOR: "" }).enabled).toBe(false);
    expect(readConfig({ TERM: "dumb" }).enabled).toBe(false);
    expect(() => readConfig({ PI_IMG_PREVIEW_BACKGROUND: "red\x1b[0m" })).toThrow(/RRGGBB/);
    expect(() => readConfig({ PI_IMG_PREVIEW_COLOR: "16" })).toThrow(/auto/);
  });
});
