// Font samples: a preview PNG of one font, or a comparison sheet of
// every font (the CLI counterpart of the web app's specimen shown when
// picking a font). Samples are previews, so they keep anti-aliasing and
// are NOT binarized like print output.

import { createCanvas } from "@napi-rs/canvas";
import { cssFontFor, type FontEntry } from "./fonts";

export const DEFAULT_SAMPLE_TEXT = "あいうえお アイウエオ 漢字 ABC abc 123";

const LABEL_FONT = "16px sans-serif";
const MARGIN = 16;

function measure(font: string, text: string): number {
  const ctx = createCanvas(8, 8).getContext("2d");
  ctx.font = font;
  return ctx.measureText(text).width;
}

/** One font's sample as a PNG sized to the text. */
export function samplePng(entry: FontEntry, sizePx: number, text: string): Buffer {
  const font = cssFontFor(entry, sizePx);
  const textWidth = Math.ceil(measure(font, text));
  const width = Math.max(1, textWidth + MARGIN * 2);
  const height = Math.ceil(sizePx * 1.9);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000000";
  ctx.font = font;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, MARGIN, sizePx * 1.3);
  return canvas.toBuffer("image/png");
}

/**
 * Comparison sheet: one row per font — a small id label (in a neutral
 * sans, so it stays readable) above the sample in the font itself.
 * Bundled fonts come first, then imported ones.
 */
export function sampleSheetPng(entries: FontEntry[], sizePx: number, text: string): Buffer {
  const labelHeight = 22;
  const sampleHeight = Math.ceil(sizePx * 1.6);
  const rowGap = 14;
  const rowHeight = labelHeight + sampleHeight + rowGap;

  let contentWidth = 0;
  const fonts = entries.map((entry) => {
    const font = cssFontFor(entry, sizePx);
    contentWidth = Math.max(contentWidth, Math.ceil(measure(font, text)));
    return font;
  });
  const width = Math.min(4096, Math.max(1, contentWidth + MARGIN * 2));
  const height = entries.length * rowHeight + MARGIN;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "alphabetic";

  entries.forEach((entry, i) => {
    const rowTop = MARGIN + i * rowHeight;
    ctx.fillStyle = "#666666";
    ctx.font = LABEL_FONT;
    const source = entry.source === "user" ? " (user)" : "";
    ctx.fillText(`${entry.id}${source} — ${entry.name}`, MARGIN, rowTop + 14);
    ctx.fillStyle = "#000000";
    ctx.font = fonts[i];
    ctx.fillText(text, MARGIN, rowTop + labelHeight + sizePx * 1.05);
  });
  return canvas.toBuffer("image/png");
}
