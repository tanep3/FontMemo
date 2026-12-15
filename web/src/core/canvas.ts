// Canvas creation seam: the core rendering modules receive a factory so
// the same code runs on a DOM canvas (web app) and on a Node canvas
// implementation (CLI). Mirrors layout.ts, which takes its text
// measurement injected for the same reason.

/** Create a canvas of the given size. */
export type CanvasFactory = (width: number, height: number) => HTMLCanvasElement;

/** Default factory: a DOM canvas element (browser). */
export const domCanvasFactory: CanvasFactory = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};
