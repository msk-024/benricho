/**
 * テキスト(必要なら書式付きHTMLも)をクリップボードへ書き込む。
 *
 * @precondition html を渡す場合はサニタイズ済みであること
 * @postcondition html 指定かつ ClipboardItem 対応環境では text/html と text/plain の両方を書き込む。
 *   ClipboardItem 非対応環境では text のみを書き込む(書式なしへのフォールバック)
 * @throws {Error} Clipboard API が使えない環境(非HTTPSのLANアクセス等)や書き込み拒否時は reject する。
 *   同期例外も含め、必ず Promise の reject として通知する
 */
export async function copyToClipboard(
  text: string,
  html?: string,
): Promise<void> {
  if (typeof navigator === "undefined" || navigator.clipboard === undefined) {
    throw new Error("この環境ではクリップボードを利用できません");
  }
  if (html === undefined || typeof ClipboardItem === "undefined") {
    await navigator.clipboard.writeText(text);
    return;
  }
  await navigator.clipboard.write([
    new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }),
      "text/plain": new Blob([text], { type: "text/plain" }),
    }),
  ]);
}
