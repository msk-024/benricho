import { GIFEncoder, applyPalette, quantize } from "gifenc";
import type { GifencFormat, GifencPalette } from "gifenc";

/** 1フレーム分の RGBA ピクセル(Canvas の ImageData と同じ並び) */
export interface GifFrame {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export type GifLoopMode = "infinite" | "once";

export interface GifEncodeOptions {
  /** 1コマの表示時間(ミリ秒)。GIF は 1/100 秒単位なので 10 の倍数のみ */
  delayMs: number;
  loop: GifLoopMode;
  /** true なら透明部分を透過のまま残す(1bit透過)。false なら不透明として扱う */
  keepTransparency: boolean;
}

/**
 * 多くのブラウザは 10ms 以下の表示時間を 100ms に読み替えて再生するため、
 * 指定どおりの速さで再生される下限の 20ms を最小値とする
 */
export const GIF_MIN_DELAY_MS = 20;
export const GIF_MAX_DELAY_MS = 10_000;
/** 書き出し後の GIF サイズと処理時間が膨らみすぎないための上限 */
export const GIF_MAX_FRAMES = 100;
export const GIF_MAX_LONG_EDGE = 1024;
const GIF_MAX_COLORS = 256;
/** 透明とみなすアルファ値の境目(この値以下は透明、超えれば不透明として書き出す) */
const ALPHA_THRESHOLD = 127;
/** disposal method 2: 次のコマを描く前に、このコマの領域を背景(透明)に戻す */
const DISPOSE_RESTORE_BACKGROUND = 2;

export interface GifCanvasSize {
  width: number;
  height: number;
}

/**
 * 1コマ目の縦横比を保ち、長辺が上限を超えないように GIF の画面サイズを決める。
 *
 * @precondition sourceWidth, sourceHeight は 1 以上の整数
 * @precondition maxLongEdge は null(原寸)または 1 以上の整数
 * @postcondition 戻り値の長辺は min(元の長辺, maxLongEdge, GIF_MAX_LONG_EDGE) 以下
 * @postcondition 幅・高さはともに 1 以上の整数
 * @throws {RangeError} 事前条件に違反した場合
 */
export function computeGifCanvasSize(
  sourceWidth: number,
  sourceHeight: number,
  maxLongEdge: number | null,
): GifCanvasSize {
  assertPositiveInteger(sourceWidth, "sourceWidth");
  assertPositiveInteger(sourceHeight, "sourceHeight");
  if (maxLongEdge !== null) assertPositiveInteger(maxLongEdge, "maxLongEdge");

  const limit = Math.min(maxLongEdge ?? GIF_MAX_LONG_EDGE, GIF_MAX_LONG_EDGE);
  const longEdge = Math.max(sourceWidth, sourceHeight);
  if (longEdge <= limit) return { width: sourceWidth, height: sourceHeight };

  const scale = limit / longEdge;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

/**
 * 表示時間(ミリ秒)の入力値を検証する。
 *
 * @throws {RangeError} 範囲外、または 10ms 単位でない場合
 */
export function assertValidDelayMs(delayMs: number): void {
  if (
    !Number.isInteger(delayMs) ||
    delayMs < GIF_MIN_DELAY_MS ||
    delayMs > GIF_MAX_DELAY_MS
  ) {
    throw new RangeError(
      `表示時間は ${GIF_MIN_DELAY_MS}〜${GIF_MAX_DELAY_MS}ms の整数で指定してください: ${delayMs}`,
    );
  }
  if (delayMs % 10 !== 0) {
    throw new RangeError(
      `GIFの表示時間は10ms単位です(${delayMs}msは指定できません)`,
    );
  }
}

/** 1コマずつ追加して GIF を組み立てる書き出し器 */
export interface GifWriter {
  /** 1コマ追加する。追加後は frame を破棄してよい(内部で保持しない) */
  addFrame(frame: GifFrame): void;
  /** 終端を書き込み、GIF のバイト列を返す。以降 addFrame は呼べない */
  finish(): Uint8Array;
}

/**
 * 1コマずつ追加できる GIF 書き出し器を作る。全コマの RGBA を同時にメモリへ載せずに済むよう、
 * 追加されたコマはその場で減色・圧縮して捨てる。
 * フレームごとに最大256色へ減色し、各フレームのカラーテーブルとして書き込む。
 *
 * @precondition options.delayMs は assertValidDelayMs を満たす
 * @precondition addFrame に渡すコマはすべて同じ幅・高さで、rgba の長さは width × height × 4
 * @postcondition finish の戻り値は GIF89a 形式で、画面サイズは1コマ目と一致し、コマ数は addFrame の回数
 * @postcondition keepTransparency が true の場合、全コマに disposal 2 を設定する。
 *   disposal は「次のコマを描く前に、このコマをどう片付けるか」の指定なので、
 *   不透明なコマの次に透明部分のあるコマが来ても前のコマが透けて残らないよう、不透明なコマにも必要
 * @throws {RangeError} 事前条件違反、コマ数が GIF_MAX_FRAMES を超えた場合、0コマで finish した場合、
 *   finish 後に addFrame / finish を呼んだ場合
 */
export function createGifWriter(options: GifEncodeOptions): GifWriter {
  assertValidDelayMs(options.delayMs);
  const encoder = GIFEncoder();
  let firstFrameSize: GifCanvasSize | null = null;
  let frameCount = 0;
  let isFinished = false;

  const addFrame = (frame: GifFrame): void => {
    if (isFinished)
      throw new RangeError("書き出し済みのGIFにはコマを追加できません");
    if (frameCount >= GIF_MAX_FRAMES) {
      throw new RangeError(`コマ数は最大${GIF_MAX_FRAMES}枚までです`);
    }
    assertValidFrame(frame, frameCount, firstFrameSize);
    firstFrameSize ??= { width: frame.width, height: frame.height };
    writeQuantizedFrame(encoder, frame, options, frameCount === 0);
    frameCount += 1;
  };

  const finish = (): Uint8Array => {
    if (isFinished) throw new RangeError("GIFはすでに書き出し済みです");
    if (frameCount === 0)
      throw new RangeError("GIFにする画像が1枚もありません");
    isFinished = true;
    encoder.finish();
    return encoder.bytes();
  };

  return { addFrame, finish };
}

/**
 * 複数のフレームをまとめてアニメーション GIF にエンコードする(純粋関数)。
 * 事前・事後条件は createGifWriter と同じ。
 *
 * @throws {RangeError} frames が空、GIF_MAX_FRAMES 超、サイズ不一致などの事前条件違反
 */
export function encodeAnimatedGif(
  frames: readonly GifFrame[],
  options: GifEncodeOptions,
): Uint8Array {
  if (frames.length > GIF_MAX_FRAMES) {
    throw new RangeError(
      `コマ数は最大${GIF_MAX_FRAMES}枚までです(${frames.length}枚が指定されました)`,
    );
  }
  const writer = createGifWriter(options);
  for (const frame of frames) writer.addFrame(frame);
  return writer.finish();
}

type GifEncoderInstance = ReturnType<typeof GIFEncoder>;

function writeQuantizedFrame(
  encoder: GifEncoderInstance,
  frame: GifFrame,
  options: GifEncodeOptions,
  isFirstFrame: boolean,
): void {
  // rgba4444 は各色16段階に粗くなりグラデーションに段差が出るため、
  // 実際に透明ピクセルを含むコマだけに使い、それ以外は rgb565 で減色する
  const usesAlpha = options.keepTransparency && hasTransparentPixel(frame.rgba);
  const format: GifencFormat = usesAlpha ? "rgba4444" : "rgb565";
  const pixels = usesAlpha ? toOneBitAlpha(frame.rgba) : frame.rgba;
  const palette = quantize(pixels, GIF_MAX_COLORS, { format });
  const indexedPixels = applyPalette(pixels, palette, format);
  const transparentIndex = usesAlpha ? findTransparentIndex(palette) : -1;
  encoder.writeFrame(indexedPixels, frame.width, frame.height, {
    palette,
    delay: options.delayMs,
    // 繰り返し設定は1コマ目にだけ書き込まれる
    repeat: isFirstFrame ? toRepeatValue(options.loop) : undefined,
    transparent: transparentIndex >= 0,
    transparentIndex: Math.max(transparentIndex, 0),
    dispose: options.keepTransparency ? DISPOSE_RESTORE_BACKGROUND : -1,
  });
}

function toRepeatValue(loop: GifLoopMode): number {
  // gifenc: 0 = 無限ループ、-1 = ループ指定を書かない(1回だけ再生)
  return loop === "infinite" ? 0 : -1;
}

/** 透明とみなすピクセル(アルファがしきい値以下)が1つでもあるか */
function hasTransparentPixel(rgba: Uint8ClampedArray): boolean {
  for (let index = 3; index < rgba.length; index += 4) {
    if (rgba[index] <= ALPHA_THRESHOLD) return true;
  }
  return false;
}

/**
 * アルファをしきい値で 0 / 255 に二値化したコピーを返す。透明ピクセルは RGB も 0 にそろえる。
 * 減色後の最近傍色マッチングでは RGB の距離も効くため、二値化せずに渡すと
 * 「白っぽい半透明は不透明、黒っぽい半透明は透明」のように色で結果が変わってしまう
 */
export function toOneBitAlpha(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const result = new Uint8ClampedArray(rgba);
  for (let index = 0; index < result.length; index += 4) {
    if (result[index + 3] <= ALPHA_THRESHOLD) {
      result.fill(0, index, index + 4);
    } else {
      result[index + 3] = 255;
    }
  }
  return result;
}

function findTransparentIndex(palette: GifencPalette): number {
  return palette.findIndex((color) => color.length === 4 && color[3] === 0);
}

function assertValidFrame(
  frame: GifFrame,
  frameIndex: number,
  firstFrameSize: GifCanvasSize | null,
): void {
  const label = `${frameIndex + 1}コマ目`;
  assertPositiveInteger(frame.width, `${label}の幅`);
  assertPositiveInteger(frame.height, `${label}の高さ`);
  if (frame.rgba.length !== frame.width * frame.height * 4) {
    throw new RangeError(`${label}のピクセル数がサイズと一致しません`);
  }
  if (firstFrameSize === null) return;
  if (
    frame.width !== firstFrameSize.width ||
    frame.height !== firstFrameSize.height
  ) {
    throw new RangeError(
      `全コマを同じサイズにしてください: 1コマ目 ${firstFrameSize.width}×${firstFrameSize.height}、${label} ${frame.width}×${frame.height}`,
    );
  }
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} は 1 以上の整数が必要です: ${value}`);
  }
}
