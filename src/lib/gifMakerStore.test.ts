import { beforeEach, describe, expect, it, vi } from "vitest";
import { GIF_MAX_FRAMES } from "./gifLimits";
import {
  addGifFrames,
  beginGifEncoding,
  clearGifFrames,
  completeGifEncoding,
  failGifEncoding,
  getGifMakerState,
  moveGifFrame,
  removeGifFrame,
  resetGifMakerStoreForTest,
  subscribeGifMaker,
  updateGifSettings,
} from "./gifMakerStore";

function pngFile(name: string): File {
  return new File([new Uint8Array([0])], name, { type: "image/png" });
}

function pngFiles(count: number): File[] {
  return Array.from({ length: count }, (_, index) => pngFile(`${index}.png`));
}

const names = (): string[] =>
  getGifMakerState().frames.map((entry) => entry.file.name);

const FAKE_RESULT = { blob: new Blob(["gif"]), note: "1×1px・1コマ" };

describe("gifMakerStore: コマの並び", () => {
  beforeEach(() => resetGifMakerStoreForTest());

  it("追加したコマを出どころ付きで保持し、一意なidを振る", () => {
    addGifFrames([pngFile("a.png")], "upload");
    addGifFrames([pngFile("b.png")], "pixel-art");
    const { frames } = getGifMakerState();
    expect(names()).toEqual(["a.png", "b.png"]);
    expect(frames.map((entry) => entry.source)).toEqual([
      "upload",
      "pixel-art",
    ]);
    expect(new Set(frames.map((entry) => entry.id)).size).toBe(2);
  });

  it("並べ替え・削除を反映し、変更のたびに購読者へ通知する", () => {
    const listener = vi.fn();
    subscribeGifMaker(listener);
    addGifFrames([pngFile("a.png"), pngFile("b.png")], "upload");
    moveGifFrame(0, 1);
    expect(names()).toEqual(["b.png", "a.png"]);
    removeGifFrame(0);
    expect(names()).toEqual(["a.png"]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("端を越える移動・範囲外の削除は何もせず、通知もしない", () => {
    addGifFrames([pngFile("a.png")], "upload");
    const before = getGifMakerState();
    const listener = vi.fn();
    subscribeGifMaker(listener);
    moveGifFrame(0, 1);
    removeGifFrame(5);
    expect(getGifMakerState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("上限を超える分は追加せず、その枚数を警告として残す", () => {
    expect(addGifFrames(pngFiles(GIF_MAX_FRAMES + 2), "upload")).toBe(
      GIF_MAX_FRAMES,
    );
    const { frames, skippedNotice } = getGifMakerState();
    expect(frames).toHaveLength(GIF_MAX_FRAMES);
    expect(skippedNotice).toEqual({ count: 2, frames });
  });

  it("並びが変わったら、上限超過の警告は消える", () => {
    addGifFrames(pngFiles(GIF_MAX_FRAMES + 1), "upload");
    removeGifFrame(0);
    expect(getGifMakerState().skippedNotice).toBeNull();
  });

  it("すでに上限なら1枚も追加せず、警告だけを出す", () => {
    addGifFrames(pngFiles(GIF_MAX_FRAMES), "upload");
    const framesBefore = getGifMakerState().frames;
    expect(addGifFrames([pngFile("extra.png")], "pixel-art")).toBe(0);
    expect(getGifMakerState().frames).toBe(framesBefore);
    expect(getGifMakerState().skippedNotice?.count).toBe(1);
  });
});

describe("gifMakerStore: 設定", () => {
  beforeEach(() => resetGifMakerStoreForTest());

  it("ドット絵から来たコマを追加したときだけドット絵モードをオンにする", () => {
    addGifFrames([pngFile("a.png")], "upload");
    expect(getGifMakerState().settings.pixelated).toBe(false);
    addGifFrames([pngFile("b.png")], "pixel-art");
    expect(getGifMakerState().settings.pixelated).toBe(true);
  });

  it("利用者がオフにしたドット絵モードは、並べ替えなどでは戻らない", () => {
    addGifFrames([pngFile("a.png"), pngFile("b.png")], "pixel-art");
    updateGifSettings({ pixelated: false });
    moveGifFrame(0, 1);
    addGifFrames([pngFile("c.png")], "upload");
    expect(getGifMakerState().settings.pixelated).toBe(false);
  });

  it("設定はほかの項目を保ったまま部分的に更新できる", () => {
    updateGifSettings({ delayMs: 500 });
    updateGifSettings({ loop: "once" });
    const { settings } = getGifMakerState();
    expect(settings.delayMs).toBe(500);
    expect(settings.loop).toBe("once");
  });
});

describe("gifMakerStore: 作成", () => {
  beforeEach(() => resetGifMakerStoreForTest());

  it("コマが無ければ作成を始めない", () => {
    expect(beginGifEncoding()).toBeNull();
    expect(getGifMakerState().isEncoding).toBe(false);
  });

  it("作成中の二重開始を拒否する", () => {
    addGifFrames([pngFile("a.png")], "upload");
    expect(beginGifEncoding()).not.toBeNull();
    expect(beginGifEncoding()).toBeNull();
  });

  it("入力が変わらなければ完了時に結果を保持する", () => {
    addGifFrames([pngFile("a.png")], "upload");
    const job = beginGifEncoding();
    if (job === null) throw new Error("job should start");
    completeGifEncoding(job, FAKE_RESULT);
    expect(getGifMakerState()).toMatchObject({
      isEncoding: false,
      result: FAKE_RESULT,
    });
  });

  it("作成中にコマが変わったら、完了した結果は古いので捨てる", () => {
    addGifFrames([pngFile("a.png")], "upload");
    const job = beginGifEncoding();
    if (job === null) throw new Error("job should start");
    addGifFrames([pngFile("b.png")], "pixel-art");
    completeGifEncoding(job, FAKE_RESULT);
    expect(getGifMakerState()).toMatchObject({
      isEncoding: false,
      result: null,
    });
  });

  it("作成中に設定が変わったら、失敗も古いので表示しない", () => {
    addGifFrames([pngFile("a.png")], "upload");
    const job = beginGifEncoding();
    if (job === null) throw new Error("job should start");
    updateGifSettings({ delayMs: 300 });
    failGifEncoding(job, "失敗しました");
    expect(getGifMakerState()).toMatchObject({
      isEncoding: false,
      errorMessage: null,
    });
  });

  it("入力が変わらなければ失敗メッセージを表示する", () => {
    addGifFrames([pngFile("a.png")], "upload");
    const job = beginGifEncoding();
    if (job === null) throw new Error("job should start");
    failGifEncoding(job, "失敗しました");
    expect(getGifMakerState().errorMessage).toBe("失敗しました");
  });

  it("結果のあとでコマや設定を変えると、古い結果を捨てる(メモリを解放する)", () => {
    addGifFrames([pngFile("a.png"), pngFile("b.png")], "upload");
    const job = beginGifEncoding();
    if (job === null) throw new Error("job should start");
    completeGifEncoding(job, FAKE_RESULT);
    moveGifFrame(0, 1);
    expect(getGifMakerState().result).toBeNull();

    const job2 = beginGifEncoding();
    if (job2 === null) throw new Error("job should start");
    completeGifEncoding(job2, FAKE_RESULT);
    updateGifSettings({ loop: "once" });
    expect(getGifMakerState().result).toBeNull();

    const job3 = beginGifEncoding();
    if (job3 === null) throw new Error("job should start");
    completeGifEncoding(job3, FAKE_RESULT);
    clearGifFrames();
    expect(getGifMakerState().result).toBeNull();
  });
});
