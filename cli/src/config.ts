// CLI configuration: everything FontMemo owns on this machine lives in
// one directory, ~/.config/fontmemo/ — fonts/ for imported font files
// and config.json for the render defaults. The directory can be moved
// with the FONTMEMO_CONFIG_DIR environment variable (tests, sandboxes).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Align = "left" | "center" | "right";

export interface CliConfig {
  /** Default font id (bundled id or an imported font's id). */
  font: string;
  /** Default font size in px. */
  fontSize: number;
  /** Default paper width in px (384 = T02 class, 576 = M02S class). */
  width: number;
  lineHeight: number;
  marginX: number;
  marginY: number;
  align: Align;
}

/** Defaults mirror the web app's initial settings. */
export const DEFAULT_CONFIG: CliConfig = {
  font: "rii-pop-kaku",
  fontSize: 40,
  width: 384,
  lineHeight: 1.5,
  marginX: 16,
  marginY: 24,
  align: "left",
};

export function configDir(): string {
  return process.env.FONTMEMO_CONFIG_DIR ?? join(homedir(), ".config", "fontmemo");
}

export function fontsDir(): string {
  return join(configDir(), "fonts");
}

function configPath(): string {
  return join(configDir(), "config.json");
}

/** Create the config directory (and a starter config.json) if needed. */
export function ensureConfigDir(): void {
  mkdirSync(fontsDir(), { recursive: true });
  if (!existsSync(configPath())) {
    writeFileSync(configPath(), `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`);
  }
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Load config.json merged over the defaults; never throws on bad input. */
export function loadConfig(): CliConfig {
  ensureConfigDir();
  try {
    const parsed = JSON.parse(readFileSync(configPath(), "utf-8")) as Partial<CliConfig>;
    const align: Align =
      parsed.align === "center" || parsed.align === "right" ? parsed.align : "left";
    return {
      font: typeof parsed.font === "string" && parsed.font !== "" ? parsed.font : DEFAULT_CONFIG.font,
      fontSize: num(parsed.fontSize, DEFAULT_CONFIG.fontSize),
      width: num(parsed.width, DEFAULT_CONFIG.width),
      lineHeight: num(parsed.lineHeight, DEFAULT_CONFIG.lineHeight),
      marginX: num(parsed.marginX, DEFAULT_CONFIG.marginX),
      marginY: num(parsed.marginY, DEFAULT_CONFIG.marginY),
      align,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}
