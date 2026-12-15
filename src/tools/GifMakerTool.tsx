import { useState } from "react";
import type { ReactElement } from "react";
import { CHECKER_PATTERN_CLASS } from "../components/checkerBackground";
import { DownloadList, type DownloadItem } from "../components/DownloadList";
import { FileDrop } from "../components/FileDrop";
import { FileOrderList } from "../components/FileOrderList";
import { LabeledSlider } from "../components/LabeledSlider";
import { ToolStatus } from "../components/ToolStatus";
import { useAsyncTask } from "../hooks/useAsyncTask";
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
  type GifLoopMode,
} from "../lib/gifAnimation";
import { inspectGif } from "../lib/gifParse";

const SIZE_OPTIONS = [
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

type SizeOptionValue = (typeof SIZE_OPTIONS)[number]["value"];

/**
 * スライダーで選べる表示時間の上限。GIF としては 10 秒まで指定できるが、
 * コマ送りアニメの用途では 2 秒を超えることはまれなので、細かく操作しやすい範囲に絞っている
 */
const DELAY_SLIDER_MAX_MS = 2000;

interface GifSettings {
  delayMs: number;
  loop: GifLoopMode;
  sizeOption: SizeOptionValue;
  keepTransparency: boolean;
  pixelated: boolean;
}

const DEFAULT_SETTINGS: GifSettings = {
  delayMs: 200,
  loop: "infinite",
  sizeOption: "480",
  keepTransparency: true,
  pixelated: false,
};

interface GifResult {
  blob: Blob;
  note: string;
}

/** 複数の画像をパラパラ漫画のように並べたアニメーションGIFを作る */
export function GifMakerTool(): ReactElement {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [settings, setSettings] = useState<GifSettings>(DEFAULT_SETTINGS);
  const [result, setResult] = useState<GifResult | null>(null);
  const previewUrl = useObjectUrl(result?.blob ?? null);
  const { isProcessing, errorMessage, run } = useAsyncTask();

  // 入力や設定が変わったら、古いプレビューを見せ続けないよう結果を破棄する
  const updateFiles = (update: (current: File[]) => File[]): void => {
    setSelectedFiles(update);
    setResult(null);
  };
  const updateSettings = (patch: Partial<GifSettings>): void => {
    setSettings((current) => ({ ...current, ...patch }));
    setResult(null);
  };

  const handleMove = (index: number, direction: -1 | 1): void => {
    updateFiles((current) => {
      const next = [...current];
      const target = next[index];
      next[index] = next[index + direction];
      next[index + direction] = target;
      return next;
    });
  };

  const handleCreate = (): void => {
    run(async () => {
      setResult(await createGif(selectedFiles, settings));
    });
  };

  const isOverLimit = selectedFiles.length > GIF_MAX_FRAMES;

  return (
    <div className="space-y-4">
      <FileDrop
        accept="image/png,image/jpeg,image/webp"
        multiple
        disabled={isProcessing}
        description={`PNG / JPG / WebP(複数可・最大${GIF_MAX_FRAMES}枚)。並んだ順にコマ送りされます`}
        onFiles={(files) => updateFiles((current) => [...current, ...files])}
      />
      <FileOrderList
        files={selectedFiles}
        disabled={isProcessing}
        onMove={handleMove}
        onRemove={(index) =>
          updateFiles((current) => current.filter((_, i) => i !== index))
        }
      />
      {isOverLimit && (
        <p role="alert" className="text-sm text-danger-ink">
          コマ数が上限({GIF_MAX_FRAMES}
          枚)を超えています。減らしてから作成してください。
        </p>
      )}
      <GifSettingsForm
        settings={settings}
        disabled={isProcessing}
        onChange={updateSettings}
      />
      <button
        type="button"
        disabled={isProcessing || selectedFiles.length === 0 || isOverLimit}
        onClick={handleCreate}
        className="rounded-lg bg-action-primary px-4 py-2 text-sm font-medium text-ink-inverted hover:bg-action-primary-hover disabled:opacity-50"
      >
        GIFを作成してプレビュー
      </button>
      <ToolStatus
        isProcessing={isProcessing}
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
              onChange({ sizeOption: toSizeOptionValue(event.target.value) })
            }
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2"
          >
            {SIZE_OPTIONS.map((option) => (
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

/** select の値は文字列なので、選択肢に存在する値だけを受け付ける(未知の値は既定値に戻す) */
function toSizeOptionValue(value: string): SizeOptionValue {
  const matched = SIZE_OPTIONS.find((option) => option.value === value);
  return matched?.value ?? DEFAULT_SETTINGS.sizeOption;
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
): Promise<GifResult> {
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

function findMaxLongEdge(sizeOption: SizeOptionValue): number | null {
  const matched = SIZE_OPTIONS.find((option) => option.value === sizeOption);
  return matched?.maxLongEdge ?? null;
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
