import {
  appendFrames,
  moveFrame,
  removeFrame,
  type GifFrameEntry,
  type GifFrameSource,
} from "./gifFrameQueue";
import { GIF_MAX_FRAMES } from "./gifLimits";
import { DEFAULT_GIF_SETTINGS, type GifSettings } from "./gifMakerSettings";

export interface GifMakerResult {
  blob: Blob;
  note: string;
}

/** 上限を超えて追加できなかった枚数と、そのときのコマの並び(並びが変わったら表示しない) */
export interface GifSkippedNotice {
  count: number;
  frames: readonly GifFrameEntry[];
}

export interface GifMakerState {
  frames: readonly GifFrameEntry[];
  settings: GifSettings;
  result: GifMakerResult | null;
  isEncoding: boolean;
  errorMessage: string | null;
  skippedNotice: GifSkippedNotice | null;
}

/** 作成開始時点の入力。完了時にこれと現在の状態が同じかで、結果を採用するか決める */
export interface GifEncodingJob {
  frames: readonly GifFrameEntry[];
  settings: GifSettings;
}

const INITIAL_STATE: GifMakerState = {
  frames: [],
  settings: DEFAULT_GIF_SETTINGS,
  result: null,
  isEncoding: false,
  errorMessage: null,
  skippedNotice: null,
};

/*
 * GIF メーカーの状態(コマの並び・設定・作成結果・作成中フラグ)を、ツールを切り替えても
 * 残るようにモジュール内で保持する置き場。ドット絵ツールからコマを追加する受け渡し口も兼ねる。
 *
 * - 保持はメモリ上だけ(再読み込みで消える)。画像をブラウザのストレージに残さないための意図的な選択
 * - 並びの変更は gifFrameQueue の純粋関数で行い、ここでは状態の差し替えと購読者への通知だけを行う
 *
 * @invariant frames の長さは GIF_MAX_FRAMES 以下
 * @invariant result は、現在の frames と settings から作られたものか null(古い結果は保持しない)
 * @invariant state は変更のたびに新しいオブジェクトに差し替える(useSyncExternalStore が変化を検知できるように)
 */
let state: GifMakerState = INITIAL_STATE;
let nextFrameId = 1;
const listeners = new Set<() => void>();

function setState(patch: Partial<GifMakerState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** コマの並びを差し替え、古くなった作成結果と警告表示を捨てる */
function replaceFrames(
  frames: readonly GifFrameEntry[],
  extra: Partial<GifMakerState> = {},
): void {
  setState({ frames, result: null, skippedNotice: null, ...extra });
}

export function getGifMakerState(): GifMakerState {
  return state;
}

export function subscribeGifMaker(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * ファイルをコマとして末尾に追加する。ドット絵から来たコマを追加したときはドット絵モードをオンにする。
 *
 * @postcondition 上限(GIF_MAX_FRAMES)を超える分は追加せず、その枚数を skippedNotice に残す
 * @returns 実際に追加できた枚数
 */
export function addGifFrames(
  files: readonly File[],
  source: GifFrameSource,
): number {
  const added = files.map((file) => ({ id: nextFrameId++, file, source }));
  const frames = appendFrames(state.frames, added, GIF_MAX_FRAMES);
  const addedCount = frames.length - state.frames.length;
  const skippedCount = files.length - addedCount;
  if (addedCount === 0 && skippedCount === 0) return 0;

  const settings =
    source === "pixel-art" && addedCount > 0
      ? { ...state.settings, pixelated: true }
      : state.settings;
  if (addedCount === 0) {
    setState({ skippedNotice: { count: skippedCount, frames: state.frames } });
    return 0;
  }
  replaceFrames(frames, {
    settings,
    skippedNotice: skippedCount > 0 ? { count: skippedCount, frames } : null,
  });
  return addedCount;
}

/** index のコマを1つ前後に動かす。動かせない指定(端・範囲外)は何もしない */
export function moveGifFrame(index: number, direction: -1 | 1): void {
  const target = index + direction;
  if (!isFrameIndex(index) || !isFrameIndex(target)) return;
  replaceFrames(moveFrame(state.frames, index, direction));
}

/** index のコマを外す。範囲外は何もしない */
export function removeGifFrame(index: number): void {
  if (!isFrameIndex(index)) return;
  replaceFrames(removeFrame(state.frames, index));
}

export function clearGifFrames(): void {
  if (state.frames.length === 0 && state.skippedNotice === null) return;
  replaceFrames([]);
}

/** 設定を変更し、古くなった作成結果を捨てる */
export function updateGifSettings(patch: Partial<GifSettings>): void {
  setState({ settings: { ...state.settings, ...patch }, result: null });
}

/**
 * GIF の作成を開始する。
 *
 * @returns 作成に使う入力。すでに作成中、またはコマが無い場合は null(多重実行防止)
 */
export function beginGifEncoding(): GifEncodingJob | null {
  if (state.isEncoding || state.frames.length === 0) return null;
  setState({ isEncoding: true, errorMessage: null, result: null });
  return { frames: state.frames, settings: state.settings };
}

/**
 * 作成完了を反映する。作成中にコマや設定が変わっていたら、その結果は古いので捨てる。
 *
 * @postcondition isEncoding は false になる
 */
export function completeGifEncoding(
  job: GifEncodingJob,
  result: GifMakerResult,
): void {
  setState({ isEncoding: false, result: isCurrentJob(job) ? result : null });
}

/** 作成失敗を反映する。作成中にコマや設定が変わっていたら、古い失敗なので表示しない */
export function failGifEncoding(
  job: GifEncodingJob,
  errorMessage: string,
): void {
  setState({
    isEncoding: false,
    errorMessage: isCurrentJob(job) ? errorMessage : null,
  });
}

/** テスト用: 状態を初期値に戻す */
export function resetGifMakerStoreForTest(): void {
  state = INITIAL_STATE;
  listeners.clear();
}

function isCurrentJob(job: GifEncodingJob): boolean {
  return job.frames === state.frames && job.settings === state.settings;
}

function isFrameIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < state.frames.length;
}
