import { describe, expect, it } from "vitest";
import { inspectGif } from "./gifParse";

/**
 * 手組みの最小GIF(2×1、グローバルカラーテーブル2色、1コマ)。
 * Graphic Control Extension(表示時間 0.5 秒・透過あり)と NETSCAPE ループ拡張(3回)つき
 */
const MINIMAL_GIF = new Uint8Array([
  // ヘッダー
  ...Array.from("GIF89a", (char) => char.charCodeAt(0)),
  // 論理画面: 幅2 高さ1、グローバルカラーテーブルあり(2色)
  0x02,
  0x00,
  0x01,
  0x00,
  0x80,
  0x00,
  0x00,
  // グローバルカラーテーブル(黒・白)
  0x00,
  0x00,
  0x00,
  0xff,
  0xff,
  0xff,
  // NETSCAPE2.0 拡張(繰り返し3回)
  0x21,
  0xff,
  0x0b,
  ...Array.from("NETSCAPE2.0", (char) => char.charCodeAt(0)),
  0x03,
  0x01,
  0x03,
  0x00,
  0x00,
  // Graphic Control Extension(透過フラグ、表示時間 50/100 秒)
  0x21,
  0xf9,
  0x04,
  0x01,
  0x32,
  0x00,
  0x00,
  0x00,
  // 画像記述子: (0,0) 2×1、ローカルカラーテーブルなし
  0x2c,
  0x00,
  0x00,
  0x00,
  0x00,
  0x02,
  0x00,
  0x01,
  0x00,
  0x00,
  // LZW最小コードサイズ + 画像データ(中身は検証しないので任意の1ブロック)
  0x02,
  0x02,
  0x44,
  0x01,
  0x00,
  // トレーラー
  0x3b,
]);

describe("inspectGif", () => {
  it("画面サイズ・コマ数・表示時間・透過・ループ回数を読み取る", () => {
    expect(inspectGif(MINIMAL_GIF)).toEqual({
      version: "GIF89a",
      width: 2,
      height: 1,
      globalColorTableSize: 2,
      frameCount: 1,
      delaysMs: [500],
      transparentFlags: [true],
      frameSizes: [{ width: 2, height: 1 }],
      loopCount: 3,
    });
  });

  it("GIF以外のデータを拒否する", () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(() => inspectGif(png)).toThrow(/GIFファイルではありません/);
  });

  it("途中で途切れたデータを拒否する", () => {
    expect(() => inspectGif(MINIMAL_GIF.subarray(0, 30))).toThrow(/途切れて/);
  });
});
