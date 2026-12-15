import type { GifLoopMode } from "./gifAnimation";

/** GIF の画面サイズの選択肢(長辺の上限)。null は1コマ目の原寸(GIF_MAX_LONG_EDGE まで) */
export const GIF_SIZE_OPTIONS = [
  {
    value: "original",
    label: "1コマ目の原寸(長辺1024pxまで)",
    maxLongEdge: null,
  },
  { value: "640", label: "長辺 640px", maxLongEdge: 640 },
  { value: "480", label: "長辺 480px", maxLongEdge: 480 },
  { value: "320", label: "長辺 320px", maxLongEdge: 320 },
  { value: "240", label: "長辺 240px", maxLongEdge: 240 },
] as const;

export type GifSizeOptionValue = (typeof GIF_SIZE_OPTIONS)[number]["value"];

export interface GifSettings {
  delayMs: number;
  loop: GifLoopMode;
  sizeOption: GifSizeOptionValue;
  keepTransparency: boolean;
  pixelated: boolean;
}

export const DEFAULT_GIF_SETTINGS: GifSettings = {
  delayMs: 200,
  loop: "infinite",
  sizeOption: "480",
  keepTransparency: true,
  pixelated: false,
};

/** select の値は文字列なので、選択肢に存在する値だけを受け付ける(未知の値は既定値に戻す) */
export function toGifSizeOptionValue(value: string): GifSizeOptionValue {
  const matched = GIF_SIZE_OPTIONS.find((option) => option.value === value);
  return matched?.value ?? DEFAULT_GIF_SETTINGS.sizeOption;
}

export function findMaxLongEdge(sizeOption: GifSizeOptionValue): number | null {
  const matched = GIF_SIZE_OPTIONS.find(
    (option) => option.value === sizeOption,
  );
  return matched?.maxLongEdge ?? null;
}
