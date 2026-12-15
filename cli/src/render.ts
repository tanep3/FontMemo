// Print rendering: the same pipeline as the web app's PNG export —
// layoutText (web core) -> renderCanvas -> optional rotate90CW for
// sideways mode -> binarizeCanvas — with the canvas factory seam filled
// by @napi-rs/canvas instead of the DOM.

import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { layoutText, type SegmentInput } from "../../web/src/core/layout";
import { renderCanvas, rotate90CW } from "../../web/src/core/render";
import { binarizeCanvas } from "../../web/src/core/binarize";
import type { CanvasFactory } from "../../web/src/core/canvas";
import type { CliConfig } from "./config";
import { cssFontFor, type FontEntry } from "./fonts";

const napiFactory: CanvasFactory = (width, height) =>
  createCanvas(width, height) as unknown as HTMLCanvasElement;

/** Desktop-class canvas caps (the web app's non-iOS limits). */
const CAPS = { maxLongSide: 8192, maxArea: 8192 * 8192 };

export interface RenderRequest {
  text: string;
  font: FontEntry;
  sizePx: number;
  width: number;
  landscape: boolean;
  config: CliConfig;
}

export interface RenderResult {
  png: Buffer;
  width: number;
  height: number;
}

export function renderPng(req: RenderRequest): RenderResult {
  const font = cssFontFor(req.font, req.sizePx);
  const measureCanvas = createCanvas(8, 8);
  const mctx = measureCanvas.getContext("2d");
  const measure = (t: string): number => {
    mctx.font = font;
    return mctx.measureText(t).width;
  };
  const segment: SegmentInput = {
    text: req.text,
    sizePx: req.sizePx,
    cssFont: font,
    measure,
    segId: 0,
  };
  const layout = layoutText([segment], {
    lineHeightFactor: req.config.lineHeight,
    marginX: req.config.marginX,
    marginY: req.config.marginY,
    align: req.config.align,
    mode: req.landscape ? "sideways" : "normal",
    paperWidth: req.width,
    caps: CAPS,
    baseSizePx: req.sizePx,
  });
  if (!layout.ok) {
    throw new Error(
      layout.reason === "block-too-tall"
        ? "the sideways block is taller than the paper width (too many lines or too large a size)"
        : "the result exceeds the canvas limits (text too long)",
    );
  }
  let canvas = renderCanvas(layout, napiFactory);
  if (req.landscape) canvas = rotate90CW(canvas, napiFactory);
  const finalCanvas = binarizeCanvas(canvas, napiFactory);
  const png = (finalCanvas as unknown as Canvas).toBuffer("image/png");
  return { png, width: finalCanvas.width, height: finalCanvas.height };
}
