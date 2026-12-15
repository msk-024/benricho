import { useState } from "react";
import type { ReactElement } from "react";
import { useGifMakerState } from "../hooks/useGifMakerState";
import { GIF_MAX_FRAMES } from "../lib/gifLimits";
import { addGifFrames } from "../lib/gifMakerStore";
import { GIF_MAKER_TOOL_ID } from "../tools/toolIds";

interface AddToGifPanelProps {
  /** コマとして追加する画像。null のあいだは追加ボタンを押せない */
  imageBlob: Blob | null;
  fileName: string;
  disabled?: boolean;
}

/**
 * 変換結果を GIF メーカーのコマとして溜めるパネル。
 * 追加してもこのツールに留まるので、次の画像を変換して続けて追加できる。
 *
 * @postcondition 「GIFメーカーを開く」は location.hash を変えるだけ(ツール切替は App が hashchange で行う)
 */
export function AddToGifPanel({
  imageBlob,
  fileName,
  disabled = false,
}: AddToGifPanelProps): ReactElement {
  const { frames } = useGifMakerState();
  // 次の画像に変換し直したら前の画像についての表示は消えるよう、どの画像の結果かを一緒に持つ
  const [lastAdded, setLastAdded] = useState<{
    blob: Blob;
    message: string;
  } | null>(null);
  const message = lastAdded?.blob === imageBlob ? lastAdded.message : null;
  const isFull = frames.length >= GIF_MAX_FRAMES;

  const handleAdd = (): void => {
    if (imageBlob === null) return;
    const file = new File([imageBlob], fileName, { type: imageBlob.type });
    const addedCount = addGifFrames([file], "pixel-art");
    setLastAdded({
      blob: imageBlob,
      message:
        addedCount === 1
          ? `${frames.length + 1}コマ目として追加しました`
          : `コマ数の上限(${GIF_MAX_FRAMES}枚)に達しているため追加できませんでした`,
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line-subtle px-3 py-2 text-sm text-ink">
      <button
        type="button"
        disabled={disabled || imageBlob === null || isFull}
        onClick={handleAdd}
        className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium hover:bg-surface-muted disabled:opacity-50"
      >
        ＋ GIFのコマに追加
      </button>
      <span className="text-ink-soft">GIFのコマ: {frames.length}枚</span>
      {frames.length > 0 && (
        <a
          href={`#${GIF_MAKER_TOOL_ID}`}
          className="font-medium text-action-primary underline hover:text-action-primary-hover"
        >
          GIFメーカーを開く →
        </a>
      )}
      {message !== null && (
        <span role="status" className="w-full text-xs text-muted">
          {message}
        </span>
      )}
    </div>
  );
}
