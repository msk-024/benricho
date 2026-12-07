import { afterEach, describe, expect, it, vi } from "vitest";
import { copyToClipboard } from "./clipboard";

class FakeClipboardItem {
  readonly items: Record<string, Blob>;
  constructor(items: Record<string, Blob>) {
    this.items = items;
  }
}

function stubClipboard(): {
  writeText: ReturnType<typeof vi.fn>;
  write: ReturnType<typeof vi.fn>;
} {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const write = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText, write } });
  return { writeText, write };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("copyToClipboard", () => {
  it("html未指定ならプレーンテキストのみ書き込む", async () => {
    const { writeText, write } = stubClipboard();
    await copyToClipboard("abc");
    expect(writeText).toHaveBeenCalledWith("abc");
    expect(write).not.toHaveBeenCalled();
  });

  it("html指定時は text/html と text/plain の両方を書き込む", async () => {
    const { writeText, write } = stubClipboard();
    vi.stubGlobal("ClipboardItem", FakeClipboardItem);
    await copyToClipboard("# 見出し", "<h1>見出し</h1>");
    expect(writeText).not.toHaveBeenCalled();
    const [items] = write.mock.calls[0] as [FakeClipboardItem[]];
    expect(Object.keys(items[0].items).sort()).toEqual([
      "text/html",
      "text/plain",
    ]);
    expect(await items[0].items["text/html"].text()).toBe("<h1>見出し</h1>");
    expect(await items[0].items["text/plain"].text()).toBe("# 見出し");
  });

  it("ClipboardItem非対応環境ではプレーンテキストにフォールバックする", async () => {
    const { writeText, write } = stubClipboard();
    vi.stubGlobal("ClipboardItem", undefined);
    await copyToClipboard("# 見出し", "<h1>見出し</h1>");
    expect(writeText).toHaveBeenCalledWith("# 見出し");
    expect(write).not.toHaveBeenCalled();
  });

  it("Clipboard APIが無い環境では同期例外ではなくrejectで通知する", async () => {
    vi.stubGlobal("navigator", {});
    await expect(copyToClipboard("abc")).rejects.toThrow(
      "クリップボードを利用できません",
    );
  });

  it("書き込み拒否はrejectとして伝わる", async () => {
    const { writeText } = stubClipboard();
    writeText.mockRejectedValue(new Error("denied"));
    await expect(copyToClipboard("abc")).rejects.toThrow("denied");
  });
});
