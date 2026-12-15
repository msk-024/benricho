import type { ReactElement } from "react";
import { CHECKER_PATTERN_CLASS } from "../components/checkerBackground";
import { DownloadList, type DownloadItem } from "../components/DownloadList";
import { FileDrop } from "../components/FileDrop";
import { FileOrderList } from "../components/FileOrderList";
import { LabeledSlider } from "../components/LabeledSlider";
import { ToolStatus } from "../components/ToolStatus";
import { toErrorMessage } from "../hooks/useAsyncTask";
import { useGifMakerState } from "../hooks/useGifMakerState";
import { useObjectUrl } from "../hooks/useObjectUrl";
import { loadImageFromFile } from "../lib/canvas/canvasUtils";
import { renderImageToGifFrame } from "../lib/canvas/gifFrames";
import { bytesToBlob } from "../lib/download";
import {
  GIF_MAX_FRAMES,
  GIF_MIN_DELAY_MS,
  computeGifCanvasSize,
  createGifWriter,
  type GifCanvasSize,
} from "../lib/gifAnimation";
import {
  GIF_SIZE_OPTIONS,
  findMaxLongEdge,
  toGifSizeOptionValue,
  type GifSettings,
} from "../lib/gifMakerSettings";
import {
  addGifFrames,
  beginGifEncoding,
  clearGifFrames,
  completeGifEncoding,
  failGifEncoding,
  moveGifFrame,
  removeGifFrame,
  updateGifSettings,
  type GifMakerResult,
} from "../lib/gifMakerStore";
import { inspectGif } from "../lib/gifParse";

/**
 * スライダーで選べる表示時間の上限。GIF としては 10 秒まで指定できるが、
 * コマ送りアニメの用途では 2 秒を超えることはまれなので、細かく操作しやすい範囲に絞っている
 */
const DELAY_SLIDER_MAX_MS = 2000;

/**
 * 作成を開始し、終わったら結果をストアに反映する。
 * 結果はコンポーネントではなくストアに書くので、作成中に別ツールへ移動しても失われない。
 */
function startGifEncoding(): void {
  const job = beginGifEncoding();
  if (job === null) return;
  void createGif(
    job.frames.map((entry) => entry.file),
    job.settings,
  ).then(
    (result) => completeGifEncoding(job, result),
    (error: unknown) => failGifEncoding(job, toErrorMessage(error)),
  );
}

/**
 * 複数の画像をパラパラ漫画のように並べたアニメーションGIFを作る。
 * 状態(コマの並び・設定・結果)は gifMakerStore にあり、ツールを切り替えても残る(再読み込みで消える)。
 */
export function GifMakerTool(): ReactElement {
  const { frames, settings, result, isEncoding, errorMessage, skippedNotice } =
    useGifMakerState();
  const previewUrl = useObjectUrl(result?.blob ?? null);
  const skippedCount =
    skippedNotice !== null && skippedNotice.frames === frames
      ? skippedNotice.count
      : 0;

  return (
    <div className="space-y-4">
      <FileDrop
        accept="image/png,image/jpeg,image/webp"
        multiple
        disabled={isEncoding}
        description={`PNG / JPG / WebP(複数可・最大${GIF_MAX_FRAMES}枚)。並んだ順にコマ送りされます。ドット絵変換の「GIFのコマに追加」からも追加できます`}
        onFiles={(files) => addGifFrames(files, "upload")}
      />
      {skippedCount > 0 && (
        <p role="alert" className="text-sm text-danger-ink">
          コマ数の上限({GIF_MAX_FRAMES}枚)を超えたため、{skippedCount}
          枚は追加しませんでした。
        </p>
      )}
      <FileOrderList
        files={frames.map((entry) => entry.file)}
        itemKeys={frames.map((entry) => entry.id)}
        disabled={isEncoding}
        onMove={moveGifFrame}
        onRemove={removeGifFrame}
      />
      {frames.length > 0 && (
        <button
          type="button"
          disabled={isEncoding}
          onClick={clearGifFrames}
          className="text-sm text-muted underline hover:text-ink disabled:opacity-50"
        >
          コマをすべて外す
        </button>
      )}
      <GifSettingsForm
        settings={settings}
        disabled={isEncoding}
        onChange={updateGifSettings}
      />
      <button
        type="button"
        disabled={isEncoding || frames.length === 0}
        onClick={startGifEncoding}
        className="rounded-lg bg-action-primary px-4 py-2 text-sm font-medium text-ink-inverted hover:bg-action-primary-hover disabled:opacity-50"
      >
        GIFを作成してプレビュー
      </button>
      <ToolStatus
        isProcessing={isEncoding}
        errorMessage={errorMessage}
        processingLabel="GIFを作成中…(コマ数が多いと少し時間がかかります)"
      />
      {result !== null && previewUrl !== null && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-ink">プレビュー</p>
          <div
            className={`inline-block rounded-lg border border-line p-2 ${CHECKER_PATTERN_CLASS}`}
          >
            <img
              src={previewUrl}
              alt="作成したアニメーションGIFのプレビュー"
              className={`block max-w-full ${settings.pixelated ? "[image-rendering:pixelated]" : ""}`}
            />
          </div>
          <DownloadList
            items={[
              {
                fileName: "animation.gif",
                blob: result.blob,
                note: result.note,
              } satisfies DownloadItem,
            ]}
          />
        </div>
      )}
    </div>
  );
}

interface GifSettingsFormProps {
  settings: GifSettings;
  disabled: boolean;
  onChange: (patch: Partial<GifSettings>) => void;
}

function GifSettingsForm({
  settings,
  disabled,
  onChange,
}: GifSettingsFormProps): ReactElement {
  const framesPerSecond = (1000 / settings.delayMs).toFixed(1);
  return (
    <div className="space-y-4 rounded-lg border border-line bg-surface p-4">
      <LabeledSlider
        label={`1コマの表示時間(1秒あたり約${framesPerSecond}コマ)`}
        min={GIF_MIN_DELAY_MS}
        max={DELAY_SLIDER_MAX_MS}
        step={10}
        value={settings.delayMs}
        unit="ms"
        disabled={disabled}
        onChange={(delayMs) => onChange({ delayMs })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-ink">
          <span className="mb-1 block font-medium">サイズ</span>
          <select
            value={settings.sizeOption}
            disabled={disabled}
            onChange={(event) =>
              onChange({ sizeOption: toGifSizeOptionValue(event.target.value) })
            }
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2"
          >
            {GIF_SIZE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-ink">
          <span className="mb-1 block font-medium">再生</span>
          <select
            value={settings.loop}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                loop: event.target.value === "once" ? "once" : "infinite",
              })
            }
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2"
          >
            <option value="infinite">くり返し再生(無限ループ)</option>
            <option value="once">1回だけ再生</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={settings.keepTransparency}
            disabled={disabled}
            onChange={(event) =>
              onChange({ keepTransparency: event.target.checked })
            }
            className="accent-action-primary"
          />
          透過を残す(オフにすると白背景)
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={settings.pixelated}
            disabled={disabled}
            onChange={(event) => onChange({ pixelated: event.target.checked })}
            className="accent-action-primary"
          />
          ドット絵モード(拡大縮小でぼかさない)
        </label>
      </div>
      <p className="text-xs text-muted">
        GIFは1コマ256色までです。写真やグラデーションは色の段差が出ることがあります。
        半透明のふちは「透明」か「不透明」のどちらかに丸められます。
      </p>
    </div>
  );
}

/**
 * 画像ファイルを1枚ずつ読み込んで GIF に追加し、検証済みの結果を返す。
 * 全コマの画像・ピクセルを同時に保持しないよう、読み込み→描画→減色→破棄を1枚ずつ行い、
 * コマの合間にブラウザへ制御を返して処理中表示が固まらないようにする。
 *
 * @precondition files は 1 枚以上 GIF_MAX_FRAMES 枚以下
 * @postcondition 書き出した GIF を読み直し、画面サイズとコマ数が要求どおりであることを確認済み
 * @throws {Error} 画像の読み込み・エンコードに失敗した場合、または検証に失敗した場合
 */
async function createGif(
  files: readonly File[],
  settings: GifSettings,
): Promise<GifMakerResult> {
  if (files.length === 0) throw new Error("画像を追加してください");
  const writer = createGifWriter({
    delayMs: settings.delayMs,
    loop: settings.loop,
    keepTransparency: settings.keepTransparency,
  });
  let canvasSize: GifCanvasSize | null = null;
  for (const file of files) {
    const image = await loadImageFromFile(file);
    canvasSize ??= computeGifCanvasSize(
      image.naturalWidth,
      image.naturalHeight,
      findMaxLongEdge(settings.sizeOption),
    );
    writer.addFrame(renderImageToGifFrame(image, canvasSize, settings));
    await yieldToBrowser();
  }
  if (canvasSize === null) throw new Error("画像を追加してください");
  const gifBytes = writer.finish();
  assertGifShape(gifBytes, canvasSize, files.length);

  return {
    blob: bytesToBlob(gifBytes, "image/gif"),
    note: `${canvasSize.width}×${canvasSize.height}px・${files.length}コマ`,
  };
}

/** 重い同期処理の合間に描画・入力処理の機会を与える */
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * 書き出した GIF を読み直し、画面サイズとコマ数が期待どおりか検証する。
 *
 * @throws {Error} 期待と異なる場合
 */
function assertGifShape(
  gifBytes: Uint8Array,
  expectedSize: GifCanvasSize,
  expectedFrameCount: number,
): void {
  const structure = inspectGif(gifBytes);
  const isExpectedShape =
    structure.width === expectedSize.width &&
    structure.height === expectedSize.height &&
    structure.frameCount === expectedFrameCount;
  if (isExpectedShape) return;
  throw new Error(
    `GIFの書き出し結果が想定と異なります(${structure.width}×${structure.height}・${structure.frameCount}コマ)`,
  );
}
