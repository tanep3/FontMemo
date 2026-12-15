// Font registry for the CLI: the fonts bundled with the repo (metadata
// shared with the web app) plus the user's imported fonts in
// ~/.config/fontmemo/fonts/. User fonts win over bundled fonts with the
// same id. Faces are registered with @napi-rs/canvas under the same
// internal family names the web app uses (see web/src/fonts/loader.ts).

import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GlobalFonts } from "@napi-rs/canvas";
import { unzipSync } from "fflate";
import { BUNDLED_FONTS } from "../../web/src/fonts/bundled";
import { fontDisplayName, sniffFormat } from "../../web/src/fonts/fontMeta";
import { cssFont, fontStack, internalFamily } from "../../web/src/fonts/loader";
import { ensureConfigDir, fontsDir } from "./config";

export interface FontEntry {
  id: string;
  name: string;
  source: "bundled" | "user";
  /** Face files (v1 renders with the regular face only). */
  faces: { path: string; weight: number }[];
}

const FONT_EXT_RE = /\.(ttf|otf|woff|woff2)$/i;

/** Directory of the bundled font files, resolved from this bundle's
 *  location: <repo>/cli/dist/fontmemo.mjs -> <repo>/web/public/fonts/. */
function bundledFontsDir(): string {
  return fileURLToPath(new URL("../../web/public/fonts/", import.meta.url));
}

export function sanitizeId(stem: string): string {
  return stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stemOf(fileName: string): string {
  return fileName.replace(/\.[^.]*$/, "");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return ab;
}

export function bundledEntries(): FontEntry[] {
  const dir = bundledFontsDir();
  return BUNDLED_FONTS.map((font) => {
    const regular = font.faces.find((f) => f.weight === 400 && !f.italic) ?? font.faces[0];
    return {
      id: font.id,
      name: font.name,
      source: "bundled" as const,
      faces: [{ path: join(dir, regular.file), weight: regular.weight }],
    };
  });
}

function userFontFiles(): string[] {
  const dir = fontsDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => FONT_EXT_RE.test(f));
}

export function userEntries(): FontEntry[] {
  const dir = fontsDir();
  return userFontFiles().map((file) => {
    const path = join(dir, file);
    let name: string | null = null;
    try {
      name = fontDisplayName(toArrayBuffer(readFileSync(path)));
    } catch {
      name = null;
    }
    return {
      id: sanitizeId(stemOf(file)),
      name: name ?? sanitizeId(stemOf(file)),
      source: "user" as const,
      faces: [{ path, weight: 400 }],
    };
  });
}

export interface FontCatalog {
  bundled: FontEntry[];
  user: FontEntry[];
  /** Bundled + user merged by id; user fonts override bundled ones. */
  effective: FontEntry[];
  /** Bundled ids shadowed by a user font of the same id. */
  shadowed: Set<string>;
}

export function catalog(): FontCatalog {
  const bundled = bundledEntries();
  const user = userEntries();
  const byId = new Map<string, FontEntry>();
  for (const e of bundled) byId.set(e.id, e);
  const shadowed = new Set<string>();
  for (const e of user) {
    if (byId.has(e.id)) shadowed.add(e.id);
    byId.set(e.id, e);
  }
  return { bundled, user, effective: [...byId.values()], shadowed };
}

export function resolveFont(id: string): FontEntry | null {
  return catalog().effective.find((e) => e.id === id) ?? null;
}

// ---------- registration with the canvas ----------

const registered = new Set<string>();

export function familyOf(entry: FontEntry): string {
  return internalFamily(entry.source === "bundled" ? `bundled:${entry.id}` : `imported:${entry.id}`);
}

/** Register the font's faces and return its internal CSS family name. */
export function registerFont(entry: FontEntry): string {
  const family = familyOf(entry);
  if (!registered.has(entry.id)) {
    for (const face of entry.faces) {
      if (!existsSync(face.path)) {
        throw new Error(`font file missing for "${entry.id}": ${face.path}`);
      }
      GlobalFonts.registerFromPath(face.path, family);
    }
    if (!GlobalFonts.families.some((f) => f.family === family)) {
      throw new Error(`could not register font "${entry.id}" (${entry.faces[0].path})`);
    }
    registered.add(entry.id);
  }
  return family;
}

/** Full CSS font shorthand for the regular face at a size. */
export function cssFontFor(entry: FontEntry, sizePx: number): string {
  return cssFont({ weight: 400, italic: false }, sizePx, fontStack(registerFont(entry)));
}

// ---------- add / remove ----------

export interface AddedFont {
  id: string;
  name: string;
  replaced: boolean;
}

function addFontBytes(fileName: string, bytes: Buffer): AddedFont {
  const ab = toArrayBuffer(bytes);
  const format = sniffFormat(ab);
  if (!format) throw new Error(`${fileName}: not a font file (unrecognized format)`);
  if (format === "ttc") {
    throw new Error(`${fileName}: TTC collections are not supported by the CLI yet`);
  }
  const id = sanitizeId(stemOf(fileName));
  if (!id) throw new Error(`${fileName}: could not derive a font id from the file name`);
  let replaced = false;
  for (const old of userFontFiles()) {
    if (sanitizeId(stemOf(old)) === id) {
      unlinkSync(join(fontsDir(), old));
      replaced = true;
    }
  }
  writeFileSync(join(fontsDir(), `${id}.${format}`), bytes);
  return { id, name: fontDisplayName(ab) ?? id, replaced };
}

/** Import a font file, or every font inside a zip archive. */
export function addFont(srcPath: string): AddedFont[] {
  ensureConfigDir();
  const bytes = readFileSync(srcPath);
  const isZip =
    bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (isZip) {
    const entries = unzipSync(new Uint8Array(bytes));
    const added: AddedFont[] = [];
    for (const [name, data] of Object.entries(entries)) {
      if (name.endsWith("/") || !FONT_EXT_RE.test(name)) continue;
      added.push(addFontBytes(basename(name), Buffer.from(data)));
    }
    if (added.length === 0) {
      throw new Error("no font files (.ttf/.otf/.woff/.woff2) found in the zip");
    }
    return added;
  }
  return [addFontBytes(basename(srcPath), bytes)];
}

/** Delete an imported font. Bundled fonts cannot be removed. */
export function removeFont(id: string): string[] {
  const matches = userFontFiles().filter((f) => sanitizeId(stemOf(f)) === id);
  if (matches.length === 0) {
    if (BUNDLED_FONTS.some((f) => f.id === id)) {
      throw new Error(`"${id}" is a bundled font and cannot be removed`);
    }
    throw new Error(`font not found: ${id}`);
  }
  for (const f of matches) unlinkSync(join(fontsDir(), f));
  return matches;
}
