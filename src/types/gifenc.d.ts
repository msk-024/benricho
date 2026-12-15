// gifenc は型定義を同梱していないため、本アプリで使う範囲だけを宣言する。
// (@types/gifenc を追加すると依存が増えるので、imagetracerjs と同じく自前で宣言している)
declare module "gifenc" {
  /** 量子化の色空間。rgba4444 のときだけパレットにアルファ値が入る */
  export type GifencFormat = "rgb565" | "rgb444" | "rgba4444";

  /** [r, g, b] または [r, g, b, a] */
  export type GifencPalette = number[][];

  export interface QuantizeOptions {
    format?: GifencFormat;
    oneBitAlpha?: boolean | number;
    clearAlpha?: boolean;
    clearAlphaThreshold?: number;
    clearAlphaColor?: number;
  }

  export interface WriteFrameOptions {
    palette?: GifencPalette;
    /** ミリ秒。内部で 1/100 秒単位に丸められる */
    delay?: number;
    /** -1 = 1回だけ再生、0 = 無限ループ、1以上 = 繰り返し回数 */
    repeat?: number;
    transparent?: boolean;
    transparentIndex?: number;
    /** GIF の disposal method(0〜7)。-1 は自動 */
    dispose?: number;
    colorDepth?: number;
  }

  export interface GifEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: WriteFrameOptions,
    ): void;
    finish(): void;
    bytes(): Uint8Array;
    bytesView(): Uint8Array;
    reset(): void;
  }

  export function GIFEncoder(options?: {
    initialCapacity?: number;
    auto?: boolean;
  }): GifEncoderInstance;

  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: QuantizeOptions,
  ): GifencPalette;

  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: GifencPalette,
    format?: GifencFormat,
  ): Uint8Array;
}
