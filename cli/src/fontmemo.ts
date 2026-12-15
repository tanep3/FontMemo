// FontMemo CLI: render text in bundled or imported fonts to a
// print-width PNG from the terminal. Shares the web app's layout
// engine (web/src/core) and font metadata (web/src/fonts).
//
//   fontmemo render [-t text] [--font id] [--size px] [--width px]
//                   [--landscape] [-o out.png]
//   fontmemo fonts list
//   fontmemo fonts add <font.ttf|.otf|.woff|.woff2|.zip>
//   fontmemo fonts remove <id>
//   fontmemo fonts sample <id> [-o out.png] [--size px] [--text text]
//   fontmemo fonts sample --all [-o sheet.png] [--size px] [--text text]
//
// Fonts and settings live in ~/.config/fontmemo/ (fonts/ + config.json).

import { readFileSync, writeFileSync } from "node:fs";
import { loadConfig } from "./config";
import { addFont, catalog, removeFont, resolveFont } from "./fonts";
import { renderPng } from "./render";
import { DEFAULT_SAMPLE_TEXT, samplePng, sampleSheetPng } from "./sample";

const USAGE = `fontmemo — FontMemo command-line version

Usage:
  fontmemo render [-t <text>] [--font <id>] [--size <px>] [--width <px>]
                  [--landscape] [-o <out.png>]
      Render text to a print-width PNG (binarized for thermal printing).
      Without -t the text is read from standard input. Without -o the
      PNG is written to standard output. Defaults come from
      ~/.config/fontmemo/config.json.

  fontmemo fonts list
      List fonts: bundled first, then imported (user) fonts.

  fontmemo fonts add <file>
      Import a font file (.ttf/.otf/.woff/.woff2) or a zip of fonts
      into ~/.config/fontmemo/fonts/.

  fontmemo fonts remove <id>
      Remove an imported font. Bundled fonts cannot be removed.

  fontmemo fonts sample <id> [-o <out.png>] [--size <px>] [--text <text>]
  fontmemo fonts sample --all [-o <sheet.png>] [--size <px>] [--text <text>]
      Preview PNG of one font, or a comparison sheet of all fonts.

Options:
  -t, --text <text>   Text to render (render)
  --font <id>         Font id (see: fontmemo fonts list)
  --size <px>         Font size in px
  --width <px>        Paper width in px (384 = T02 class, 576 = M02S class)
  --landscape         Sideways (banner) printing
  -o, --output <file> Output PNG path (default: standard output)
  -h, --help          Show this help
`;

interface Flags {
  text?: string;
  font?: string;
  size?: string;
  width?: string;
  output?: string;
  landscape: boolean;
  all: boolean;
  help: boolean;
  positional: string[];
}

function parseFlags(args: string[]): Flags {
  const flags: Flags = { landscape: false, all: false, help: false, positional: [] };
  const takeValue = (name: string, i: number): string => {
    const v = args[i + 1];
    if (v === undefined) throw new Error(`option ${name} needs a value`);
    return v;
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const eq = arg.indexOf("=");
    const key = eq > 0 && arg.startsWith("--") ? arg.slice(0, eq) : arg;
    const inline = eq > 0 && arg.startsWith("--") ? arg.slice(eq + 1) : undefined;
    switch (key) {
      case "-t":
      case "--text":
        flags.text = inline ?? takeValue(key, i++);
        break;
      case "--font":
        flags.font = inline ?? takeValue(key, i++);
        break;
      case "--size":
        flags.size = inline ?? takeValue(key, i++);
        break;
      case "--width":
        flags.width = inline ?? takeValue(key, i++);
        break;
      case "-o":
      case "--output":
        flags.output = inline ?? takeValue(key, i++);
        break;
      case "--landscape":
        flags.landscape = true;
        break;
      case "--all":
        flags.all = true;
        break;
      case "-h":
      case "--help":
        flags.help = true;
        break;
      default:
        if (arg.startsWith("-")) throw new Error(`unknown option: ${arg}`);
        flags.positional.push(arg);
    }
  }
  return flags;
}

function parsePositiveInt(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} must be a positive integer: ${value}`);
  return n;
}

function clampSize(px: number): number {
  return Math.max(6, Math.min(400, Math.round(px)));
}

function writePng(png: Buffer, output: string | undefined, describe: string): void {
  if (output) {
    writeFileSync(output, png);
    console.log(`${describe}: ${output} (${png.length} bytes)`);
  } else {
    process.stdout.write(png);
  }
}

function cmdRender(flags: Flags): void {
  const config = loadConfig();
  let text = flags.text;
  if (text === undefined) {
    text = readFileSync(0, "utf-8").replace(/\r?\n$/, "");
  }
  if (text.trim() === "") throw new Error("no text to render (use -t or standard input)");
  const fontId = flags.font ?? config.font;
  const font = resolveFont(fontId);
  if (!font) {
    throw new Error(`font not found: ${fontId} (see: fontmemo fonts list)`);
  }
  const sizePx = clampSize(parsePositiveInt(flags.size, "--size") ?? config.fontSize);
  const width = parsePositiveInt(flags.width, "--width") ?? config.width;
  const result = renderPng({ text, font, sizePx, width, landscape: flags.landscape, config });
  writePng(result.png, flags.output, `rendered ${result.width}x${result.height}`);
}

function cmdFontsList(): void {
  const { bundled, user, shadowed } = catalog();
  const rows: [string, string, string][] = [];
  for (const e of bundled) {
    rows.push([e.id, e.name, shadowed.has(e.id) ? "bundled (overridden by user font)" : "bundled"]);
  }
  for (const e of user) rows.push([e.id, e.name, "user"]);
  const idWidth = Math.max(...rows.map((r) => r[0].length), 2);
  for (const [id, name, source] of rows) {
    console.log(`${id.padEnd(idWidth)}  ${name}  [${source}]`);
  }
}

function cmdFontsSample(flags: Flags): void {
  const config = loadConfig();
  const sizePx = clampSize(parsePositiveInt(flags.size, "--size") ?? config.fontSize);
  const text = flags.text ?? DEFAULT_SAMPLE_TEXT;
  if (flags.all) {
    const { bundled, user } = catalog();
    const entries = [...bundled.filter((b) => !user.some((u) => u.id === b.id)), ...user];
    // Keep bundled order, with user fonts after; shadowed bundled ids are
    // represented by their user replacement.
    const png = sampleSheetPng(entries, sizePx, text);
    writePng(png, flags.output, `sample sheet (${entries.length} fonts)`);
    return;
  }
  const id = flags.positional[0];
  if (!id) throw new Error("usage: fontmemo fonts sample <id> | fontmemo fonts sample --all");
  const font = resolveFont(id);
  if (!font) throw new Error(`font not found: ${id} (see: fontmemo fonts list)`);
  const png = samplePng(font, sizePx, text);
  writePng(png, flags.output, `sample of ${id}`);
}

function cmdFonts(args: string[]): void {
  const sub = args[0];
  const flags = parseFlags(args.slice(1));
  switch (sub) {
    case "list":
      cmdFontsList();
      return;
    case "add": {
      const file = flags.positional[0];
      if (!file) throw new Error("usage: fontmemo fonts add <font file or zip>");
      for (const added of addFont(file)) {
        console.log(
          `${added.replaced ? "replaced" : "added"}: ${added.id} (${added.name})`,
        );
      }
      return;
    }
    case "remove": {
      const id = flags.positional[0];
      if (!id) throw new Error("usage: fontmemo fonts remove <id>");
      const removed = removeFont(id);
      console.log(`removed: ${id} (${removed.join(", ")})`);
      return;
    }
    case "sample":
      cmdFontsSample(flags);
      return;
    default:
      throw new Error(
        `unknown fonts subcommand: ${sub ?? "(none)"} (list | add | remove | sample)`,
      );
  }
}

function main(): void {
  const [command, ...rest] = process.argv.slice(2);
  if (command === undefined || command === "-h" || command === "--help") {
    console.log(USAGE);
    return;
  }
  if (command === "render") {
    const flags = parseFlags(rest);
    if (flags.help) {
      console.log(USAGE);
      return;
    }
    cmdRender(flags);
    return;
  }
  if (command === "fonts") {
    cmdFonts(rest);
    return;
  }
  throw new Error(`unknown command: ${command} (render | fonts)`);
}

try {
  main();
} catch (err) {
  console.error(`fontmemo: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
