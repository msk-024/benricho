/** GIF を構造レベルで読み取った結果(書き出した GIF の検証用) */
export interface GifStructure {
  version: "GIF87a" | "GIF89a";
  width: number;
  height: number;
  /** グローバルカラーテーブルの色数(2の累乗に切り上げ済み)。無ければ 0 */
  globalColorTableSize: number;
  frameCount: number;
  /** 各コマの表示時間(ミリ秒)。Graphic Control Extension が無いコマは 0 */
  delaysMs: number[];
  /** 各コマの透過フラグ */
  transparentFlags: boolean[];
  /** 各コマの描画サイズ */
  frameSizes: { width: number; height: number }[];
  /** NETSCAPE2.0 拡張の繰り返し回数(0 = 無限)。拡張が無ければ null(1回だけ再生) */
  loopCount: number | null;
}

const EXTENSION_INTRODUCER = 0x21;
const IMAGE_SEPARATOR = 0x2c;
const TRAILER = 0x3b;
const GRAPHIC_CONTROL_LABEL = 0xf9;
const APPLICATION_LABEL = 0xff;
const HEADER_LENGTH = 6;
const LOGICAL_SCREEN_DESCRIPTOR_LENGTH = 7;
const IMAGE_DESCRIPTOR_LENGTH = 9;

/**
 * GIF のバイト列をブロック単位で読み取り、画面サイズ・コマ数・表示時間・ループ設定を返す。
 * ピクセルの LZW 展開は行わない(サイズとコマ構成の検証に必要な情報だけを読む)。
 *
 * @precondition bytes は GIF ファイル全体
 * @postcondition frameCount === delaysMs.length === transparentFlags.length === frameSizes.length
 * @throws {Error} GIF 署名が無い、途中で途切れている、または未知のブロックがある場合
 */
export function inspectGif(bytes: Uint8Array): GifStructure {
  const reader = new GifReader(bytes);
  const version = readVersion(reader);
  const width = reader.uint16(6);
  const height = reader.uint16(8);
  const packed = reader.byte(10);
  const globalColorTableSize = colorTableEntries(packed);
  let offset =
    HEADER_LENGTH + LOGICAL_SCREEN_DESCRIPTOR_LENGTH + globalColorTableSize * 3;

  const result: GifStructure = {
    version,
    width,
    height,
    globalColorTableSize,
    frameCount: 0,
    delaysMs: [],
    transparentFlags: [],
    frameSizes: [],
    loopCount: null,
  };
  let pendingControl: { delayMs: number; transparent: boolean } | null = null;

  for (;;) {
    const blockType = reader.byte(offset);
    if (blockType === TRAILER) return result;
    if (blockType === EXTENSION_INTRODUCER) {
      const label = reader.byte(offset + 1);
      if (label === GRAPHIC_CONTROL_LABEL) {
        pendingControl = readGraphicControl(reader, offset + 2);
      } else if (label === APPLICATION_LABEL) {
        result.loopCount =
          readNetscapeLoop(reader, offset + 2) ?? result.loopCount;
      }
      offset = reader.skipSubBlocks(offset + 2);
      continue;
    }
    if (blockType === IMAGE_SEPARATOR) {
      result.frameCount += 1;
      result.frameSizes.push({
        width: reader.uint16(offset + 5),
        height: reader.uint16(offset + 7),
      });
      result.delaysMs.push(pendingControl?.delayMs ?? 0);
      result.transparentFlags.push(pendingControl?.transparent ?? false);
      pendingControl = null;
      const imagePacked = reader.byte(offset + IMAGE_DESCRIPTOR_LENGTH);
      offset +=
        IMAGE_DESCRIPTOR_LENGTH + 1 + colorTableEntries(imagePacked) * 3;
      // LZW 最小コードサイズの 1 バイトを飛ばしてから画像データのサブブロック列
      offset = reader.skipSubBlocks(offset + 1);
      continue;
    }
    throw new Error(
      `GIFに未知のブロック(0x${blockType.toString(16)})があります(位置 ${offset})`,
    );
  }
}

function readVersion(reader: GifReader): GifStructure["version"] {
  const signature = reader.ascii(0, HEADER_LENGTH);
  if (signature !== "GIF87a" && signature !== "GIF89a") {
    throw new Error("GIFファイルではありません(署名が一致しません)");
  }
  return signature;
}

/** パックフィールドの最上位ビットが立っていればカラーテーブルの色数を返す(1色=3バイト) */
function colorTableEntries(packed: number): number {
  const hasColorTable = (packed & 0x80) !== 0;
  if (!hasColorTable) return 0;
  return 2 ** ((packed & 0x07) + 1);
}

function readGraphicControl(
  reader: GifReader,
  blockStart: number,
): { delayMs: number; transparent: boolean } {
  // [ブロック長=4][packed][delay(2)][透明色index][終端]
  const packed = reader.byte(blockStart + 1);
  const delayCentiseconds = reader.uint16(blockStart + 2);
  return {
    delayMs: delayCentiseconds * 10,
    transparent: (packed & 0x01) !== 0,
  };
}

function readNetscapeLoop(
  reader: GifReader,
  blockStart: number,
): number | null {
  // [ブロック長=11]["NETSCAPE2.0"][サブブロック長=3][0x01][繰り返し回数(2)]
  if (reader.byte(blockStart) !== 11) return null;
  if (reader.ascii(blockStart + 1, 11) !== "NETSCAPE2.0") return null;
  return reader.uint16(blockStart + 14);
}

/** 範囲外アクセスを例外にする小さな読み取りヘルパー */
class GifReader {
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  byte(offset: number): number {
    if (offset < 0 || offset >= this.bytes.length) {
      throw new Error("GIFデータが途中で途切れています");
    }
    return this.bytes[offset];
  }

  uint16(offset: number): number {
    return this.byte(offset) | (this.byte(offset + 1) << 8);
  }

  ascii(offset: number, length: number): string {
    let text = "";
    for (let index = 0; index < length; index += 1) {
      text += String.fromCharCode(this.byte(offset + index));
    }
    return text;
  }

  /** offset から始まるサブブロック列を読み飛ばし、終端(長さ0)の次の位置を返す */
  skipSubBlocks(offset: number): number {
    let cursor = offset;
    for (;;) {
      const length = this.byte(cursor);
      cursor += 1;
      if (length === 0) return cursor;
      cursor += length;
    }
  }
}
