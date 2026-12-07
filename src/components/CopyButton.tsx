import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { copyToClipboard } from "../lib/clipboard";

interface CopyButtonProps {
  /** プレーンテキストとしてコピーする内容(html指定時は貼り先が書式非対応の場合の代替) */
  text: string;
  /**
   * 指定時は書式付き(text/html)でもコピーする。
   * 呼び出し側でサニタイズ済みのHTMLのみを渡すこと。
   */
  html?: string;
  label?: string;
  disabled?: boolean;
}

/** クリップボードへのコピーと完了フィードバック */
export function CopyButton({
  text,
  html,
  label = "コピー",
  disabled = false,
}: CopyButtonProps): ReactElement {
  const [feedback, setFeedback] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const showFeedback = (state: "copied" | "failed"): void => {
    setFeedback(state);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback("idle"), 2000);
  };

  const handleCopy = (): void => {
    void copyToClipboard(text, html)
      .then(() => showFeedback("copied"))
      .catch(() => showFeedback("failed"));
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      disabled={disabled || text === ""}
      className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
    >
      {feedback === "copied"
        ? "✓ コピーしました"
        : feedback === "failed"
          ? "コピー失敗"
          : label}
    </button>
  );
}
