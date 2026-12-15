import { computeFitRect } from "../fitRect";
import type { GifCanvasSize, GifFrame } from "../gifAnimation";
import { createCanvas } from "./canvasUtils";

export interface GifFrameRenderOptions {
  /** false の場合は透明部分と余白を白で塗りつぶす */
  keepTransparency: boolean;
  /** true なら拡大縮小時に補間しない(ドット絵のくっきり感を保つ) */
  pixelated: boolean;
}

const OPAQUE_BACKGROUND_COLOR = "#ffffff";

/**
 * 画像を GIF の画面サイズの中央に、縦横比を保って最大サイズで描き、RGBA を取り出す。
 * 1コマ目と縦横比が違う画像は上下または左右に余白(透明または白)ができる。
 *
 * @precondition image はデコード済み
 * @precondition canvasSize の幅・高さは 1 以上の整数
 * @postcondition 戻り値の width/height は canvasSize と一致し、rgba の長さは width × height × 4
 * @throws {Error} Canvas コンテキストが取得できない場合
 */
export function renderImageToGifFrame(
  image: HTMLImageElement,
  canvasSize: GifCanvasSize,
  options: GifFrameRenderOptions,
): GifFrame {
  const { width, height } = canvasSize;
  const { context } = createCanvas(width, height);
  if (!options.keepTransparency) {
    context.fillStyle = OPAQUE_BACKGROUND_COLOR;
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingEnabled = !options.pixelated;
  const rect = computeFitRect(
    image.naturalWidth,
    image.naturalHeight,
    width,
    height,
    0,
  );
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
  return {
    width,
    height,
    rgba: context.getImageData(0, 0, width, height).data,
  };
}
