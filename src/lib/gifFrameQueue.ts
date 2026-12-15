/** GIF のコマ候補がどこから来たか */
export type GifFrameSource = "upload" | "pixel-art";

/** GIF メーカーに並ぶ1コマ分の入力 */
export interface GifFrameEntry {
  /** 並べ替えても同じコマを指せるよう、追加時に振る一意な番号 */
  id: number;
  file: File;
  source: GifFrameSource;
}

/**
 * 末尾にコマを追加した新しい配列を返す(純粋関数)。
 *
 * @precondition maxFrames は 1 以上の整数
 * @postcondition 元の entries はすべて残り、added は先頭から上限(maxFrames)に収まる分だけ追加される
 *   (entries がすでに上限以上なら何も追加しない)
 * @postcondition 引数の配列は変更しない
 */
export function appendFrames(
  entries: readonly GifFrameEntry[],
  added: readonly GifFrameEntry[],
  maxFrames: number,
): GifFrameEntry[] {
  const room = Math.max(maxFrames - entries.length, 0);
  return [...entries, ...added.slice(0, room)];
}

/**
 * index のコマを direction の向きに1つ動かした新しい配列を返す(純粋関数)。
 * 端を越える移動・範囲外の index は何もしない(同じ並びのコピーを返す)。
 *
 * @postcondition 引数の配列は変更しない
 */
export function moveFrame(
  entries: readonly GifFrameEntry[],
  index: number,
  direction: -1 | 1,
): GifFrameEntry[] {
  const target = index + direction;
  const next = [...entries];
  if (!isIndexInRange(entries, index) || !isIndexInRange(entries, target)) {
    return next;
  }
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * index のコマを除いた新しい配列を返す(純粋関数)。範囲外の index は何もしない。
 *
 * @postcondition 引数の配列は変更しない
 */
export function removeFrame(
  entries: readonly GifFrameEntry[],
  index: number,
): GifFrameEntry[] {
  return entries.filter((_, currentIndex) => currentIndex !== index);
}

function isIndexInRange(
  entries: readonly GifFrameEntry[],
  index: number,
): boolean {
  return Number.isInteger(index) && index >= 0 && index < entries.length;
}
