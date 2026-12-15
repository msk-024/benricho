import { useSyncExternalStore } from "react";
import {
  getGifMakerState,
  subscribeGifMaker,
  type GifMakerState,
} from "../lib/gifMakerStore";

/** GIF メーカーの状態(ツールをまたいで共有)を購読する */
export function useGifMakerState(): GifMakerState {
  return useSyncExternalStore(subscribeGifMaker, getGifMakerState);
}
