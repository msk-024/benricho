import type { ReactElement } from "react";
import { formatBytes } from "../lib/fileName";

interface FileOrderListProps {
  files: readonly File[];
  /**
   * 各行の React key(files と同じ順・同じ長さ)。同名ファイルが並ぶ場合に行を正しく区別するために渡す。
   * 省略時は位置とファイル名から作る
   */
  itemKeys?: readonly (string | number)[];
  disabled?: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
}

/** 選択済みファイルの並び替え・削除ができる一覧(結合順・ページ順の調整用) */
export function FileOrderList({
  files,
  itemKeys,
  disabled = false,
  onMove,
  onRemove,
}: FileOrderListProps): ReactElement | null {
  if (files.length === 0) return null;
  return (
    <ol className="divide-y divide-line-subtle rounded-lg border border-line bg-surface">
      {files.map((file, index) => (
        <li
          key={itemKeys?.[index] ?? `${index}-${file.name}`}
          className="flex items-center gap-2 px-4 py-2.5"
        >
          <span className="w-6 shrink-0 text-right font-mono text-xs text-subtle">
            {index + 1}.
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink-strong">
              {file.name}
            </p>
            <p className="text-xs text-muted">{formatBytes(file.size)}</p>
          </div>
          <button
            type="button"
            disabled={disabled || index === 0}
            onClick={() => onMove(index, -1)}
            className="rounded border border-line-strong px-2 py-1 text-xs text-ink-soft hover:bg-surface-muted disabled:opacity-30"
            aria-label={`${file.name} を上へ移動`}
          >
            ↑
          </button>
          <button
            type="button"
            disabled={disabled || index === files.length - 1}
            onClick={() => onMove(index, 1)}
            className="rounded border border-line-strong px-2 py-1 text-xs text-ink-soft hover:bg-surface-muted disabled:opacity-30"
            aria-label={`${file.name} を下へ移動`}
          >
            ↓
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRemove(index)}
            className="rounded border border-danger-border px-2 py-1 text-xs text-action-destructive hover:bg-danger-bg disabled:opacity-30"
            aria-label={`${file.name} を一覧から外す`}
          >
            外す
          </button>
        </li>
      ))}
    </ol>
  );
}
