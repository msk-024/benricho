import { describe, expect, it } from "vitest";
import {
  GIF_MAX_FRAMES,
  GIF_MAX_LONG_EDGE,
  assertValidDelayMs,
  computeGifCanvasSize,
  createGifWriter,
  encodeAnimatedGif,
  toOneBitAlpha,
  type GifEncodeOptions,
  type GifFrame,
} from "./gifAnimation";
import { inspectGif } from "./gifParse";

/** 単色で塗りつぶしたフレームを作る */
function solidFrame(
  width: number,
  height: number,
  [r, g, b, a]: [number, number, number, number],
): GifFrame {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < rgba.length; index += 4) {
    rgba[index] = r;
    rgba[index + 1] = g;
    rgba[index + 2] = b;
    rgba[index + 3] = a;
  }
  return { width, height, rgba };
}

/** 左半分が透明、右半分が不透明な色のフレーム */
function halfTransparentFrame(width: number, height: number): GifFrame {
  const frame = solidFrame(width, height, [200, 30, 30, 255]);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < Math.floor(width / 2); x += 1) {
      frame.rgba[(y * width + x) * 4 + 3] = 0;
    }
  }
  return frame;
}

const BASE_OPTIONS: GifEncodeOptions = {
  delayMs: 100,
  loop: "infinite",
  keepTransparency: false,
};

describe("encodeAnimatedGif", () => {
  it("画面サイズ・コマ数・表示時間が指定どおりのGIF89aを書き出す", () => {
    const frames = [
      solidFrame(37, 23, [255, 0, 0, 255]),
      solidFrame(37, 23, [0, 255, 0, 255]),
      solidFrame(37, 23, [0, 0, 255, 255]),
    ];
    const gif = inspectGif(
      encodeAnimatedGif(frames, { ...BASE_OPTIONS, delayMs: 250 }),
    );
    expect(gif.version).toBe("GIF89a");
    expect(gif.width).toBe(37);
    expect(gif.height).toBe(23);
    expect(gif.frameCount).toBe(3);
    expect(gif.frameSizes).toEqual([
      { width: 37, height: 23 },
      { width: 37, height: 23 },
      { width: 37, height: 23 },
    ]);
    expect(gif.delaysMs).toEqual([250, 250, 250]);
  });

  it("無限ループ指定では繰り返し回数0のNETSCAPE拡張を書き込む", () => {
    const gif = inspectGif(
      encodeAnimatedGif([solidFrame(4, 4, [0, 0, 0, 255])], BASE_OPTIONS),
    );
    expect(gif.loopCount).toBe(0);
  });

  it("1回だけ再生の指定ではループ拡張を書き込まない", () => {
    const gif = inspectGif(
      encodeAnimatedGif([solidFrame(4, 4, [0, 0, 0, 255])], {
        ...BASE_OPTIONS,
        loop: "once",
      }),
    );
    expect(gif.loopCount).toBeNull();
  });

  it("透過を残す指定では透明部分のあるコマに透過フラグが立つ", () => {
    const frames = [
      halfTransparentFrame(10, 6),
      solidFrame(10, 6, [10, 10, 10, 255]),
    ];
    const gif = inspectGif(
      encodeAnimatedGif(frames, { ...BASE_OPTIONS, keepTransparency: true }),
    );
    expect(gif.transparentFlags).toEqual([true, false]);
  });

  it("透過を残す指定でも、透明部分の無いコマは16段階より細かく減色される", () => {
    // 赤だけ 0〜255 を1段ずつ変えた 256×1 のグラデーション(rgba4444だと16色に潰れる)
    const gradient = solidFrame(256, 1, [0, 0, 0, 255]);
    for (let x = 0; x < 256; x += 1) gradient.rgba[x * 4] = x;
    const gif = inspectGif(
      encodeAnimatedGif([gradient], {
        ...BASE_OPTIONS,
        keepTransparency: true,
      }),
    );
    expect(gif.transparentFlags).toEqual([false]);
    // 1コマ目のパレットはグローバルカラーテーブルに入る。rgb565なら赤は32段階になる
    expect(gif.globalColorTableSize).toBeGreaterThan(16);
  });

  it("透過を残さない指定では透過フラグを立てない", () => {
    const gif = inspectGif(
      encodeAnimatedGif([halfTransparentFrame(10, 6)], BASE_OPTIONS),
    );
    expect(gif.transparentFlags).toEqual([false]);
  });

  it("フレームが空なら例外を投げる", () => {
    expect(() => encodeAnimatedGif([], BASE_OPTIONS)).toThrow(RangeError);
  });

  it("コマ数が上限を超えたら例外を投げる", () => {
    const frame = solidFrame(1, 1, [0, 0, 0, 255]);
    const frames = Array.from({ length: GIF_MAX_FRAMES + 1 }, () => frame);
    expect(() => encodeAnimatedGif(frames, BASE_OPTIONS)).toThrow(RangeError);
  });

  it("サイズの違うコマが混ざっていたら例外を投げる", () => {
    const frames = [
      solidFrame(4, 4, [0, 0, 0, 255]),
      solidFrame(4, 5, [0, 0, 0, 255]),
    ];
    expect(() => encodeAnimatedGif(frames, BASE_OPTIONS)).toThrow(/同じサイズ/);
  });

  it("ピクセル数がサイズと合わなければ例外を投げる", () => {
    const broken: GifFrame = {
      width: 4,
      height: 4,
      rgba: new Uint8ClampedArray(10),
    };
    expect(() => encodeAnimatedGif([broken], BASE_OPTIONS)).toThrow(RangeError);
  });
});

describe("createGifWriter", () => {
  it("1コマずつ追加した枚数がそのままコマ数になる", () => {
    const writer = createGifWriter(BASE_OPTIONS);
    writer.addFrame(solidFrame(8, 6, [255, 0, 0, 255]));
    writer.addFrame(solidFrame(8, 6, [0, 0, 255, 255]));
    const gif = inspectGif(writer.finish());
    expect(gif.frameCount).toBe(2);
    expect([gif.width, gif.height]).toEqual([8, 6]);
  });

  it("1コマも追加せずに書き出すと例外を投げる", () => {
    expect(() => createGifWriter(BASE_OPTIONS).finish()).toThrow(RangeError);
  });

  it("書き出し後の追加・二重書き出しを拒否する", () => {
    const writer = createGifWriter(BASE_OPTIONS);
    writer.addFrame(solidFrame(2, 2, [0, 0, 0, 255]));
    writer.finish();
    expect(() => writer.addFrame(solidFrame(2, 2, [0, 0, 0, 255]))).toThrow(
      RangeError,
    );
    expect(() => writer.finish()).toThrow(RangeError);
  });

  it("上限を超えるコマの追加を拒否する", () => {
    const writer = createGifWriter(BASE_OPTIONS);
    const frame = solidFrame(1, 1, [0, 0, 0, 255]);
    for (let index = 0; index < GIF_MAX_FRAMES; index += 1) {
      writer.addFrame(frame);
    }
    expect(() => writer.addFrame(frame)).toThrow(RangeError);
  });

  it("不正な表示時間では作成時点で例外を投げる", () => {
    expect(() => createGifWriter({ ...BASE_OPTIONS, delayMs: 15 })).toThrow(
      RangeError,
    );
  });
});

describe("toOneBitAlpha", () => {
  it("色に関係なく、しきい値127以下は完全透明(RGBも0)、超えれば不透明になる", () => {
    const rgba = new Uint8ClampedArray([
      255,
      255,
      255,
      100, // 白・半透明 → 透明
      0,
      0,
      0,
      100, // 黒・半透明 → 透明
      10,
      20,
      30,
      127, // 境界値 → 透明
      10,
      20,
      30,
      128, // 境界値+1 → 不透明
      200,
      100,
      50,
      255, // 不透明 → そのまま
    ]);
    expect(Array.from(toOneBitAlpha(rgba))).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 20, 30, 255, 200, 100, 50, 255,
    ]);
  });

  it("元の配列は書き換えない", () => {
    const rgba = new Uint8ClampedArray([1, 2, 3, 50]);
    toOneBitAlpha(rgba);
    expect(Array.from(rgba)).toEqual([1, 2, 3, 50]);
  });
});

describe("assertValidDelayMs", () => {
  it("20〜10000msの10ms単位を受け付ける", () => {
    expect(() => assertValidDelayMs(20)).not.toThrow();
    expect(() => assertValidDelayMs(10_000)).not.toThrow();
  });

  it("範囲外・10ms単位でない値・非整数を拒否する", () => {
    expect(() => assertValidDelayMs(10)).toThrow(RangeError);
    expect(() => assertValidDelayMs(10_010)).toThrow(RangeError);
    expect(() => assertValidDelayMs(105)).toThrow(/10ms単位/);
    expect(() => assertValidDelayMs(100.5)).toThrow(RangeError);
  });
});

describe("computeGifCanvasSize", () => {
  it("長辺が上限以下なら元のサイズのまま", () => {
    expect(computeGifCanvasSize(300, 200, 480)).toEqual({
      width: 300,
      height: 200,
    });
  });

  it("長辺を上限に合わせて縦横比を保ったまま縮小する", () => {
    expect(computeGifCanvasSize(1000, 500, 480)).toEqual({
      width: 480,
      height: 240,
    });
    expect(computeGifCanvasSize(300, 900, 240)).toEqual({
      width: 80,
      height: 240,
    });
  });

  it("原寸指定(null)でもアプリの上限サイズで頭打ちにする", () => {
    expect(computeGifCanvasSize(4000, 2000, null)).toEqual({
      width: GIF_MAX_LONG_EDGE,
      height: GIF_MAX_LONG_EDGE / 2,
    });
  });

  it("極端に細長い画像でも短辺が0にならない", () => {
    expect(computeGifCanvasSize(5000, 1, 100)).toEqual({
      width: 100,
      height: 1,
    });
  });

  it("不正なサイズを拒否する", () => {
    expect(() => computeGifCanvasSize(0, 10, 100)).toThrow(RangeError);
    expect(() => computeGifCanvasSize(10, 10, 0)).toThrow(RangeError);
  });
});
