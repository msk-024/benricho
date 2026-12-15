import { describe, expect, it } from "vitest";
import {
  appendFrames,
  moveFrame,
  removeFrame,
  type GifFrameEntry,
} from "./gifFrameQueue";

function entry(id: number): GifFrameEntry {
  return {
    id,
    file: new File([new Uint8Array([id])], `${id}.png`, { type: "image/png" }),
    source: "upload",
  };
}

const ids = (entries: readonly GifFrameEntry[]): number[] =>
  entries.map((item) => item.id);

describe("appendFrames", () => {
  it("末尾に追加し、元の配列は変更しない", () => {
    const original = [entry(1)];
    const next = appendFrames(original, [entry(2), entry(3)], 10);
    expect(ids(next)).toEqual([1, 2, 3]);
    expect(ids(original)).toEqual([1]);
  });

  it("上限を超える分は先頭から入る分だけ追加する", () => {
    const next = appendFrames([entry(1), entry(2)], [entry(3), entry(4)], 3);
    expect(ids(next)).toEqual([1, 2, 3]);
  });

  it("すでに上限以上なら何も追加しない(既存のコマは消さない)", () => {
    const next = appendFrames([entry(1), entry(2)], [entry(3)], 1);
    expect(ids(next)).toEqual([1, 2]);
  });
});

describe("moveFrame", () => {
  const entries = [entry(1), entry(2), entry(3)];

  it("前後のコマと入れ替える", () => {
    expect(ids(moveFrame(entries, 1, -1))).toEqual([2, 1, 3]);
    expect(ids(moveFrame(entries, 1, 1))).toEqual([1, 3, 2]);
  });

  it("端を越える移動・範囲外のindexは並びを変えない", () => {
    expect(ids(moveFrame(entries, 0, -1))).toEqual([1, 2, 3]);
    expect(ids(moveFrame(entries, 2, 1))).toEqual([1, 2, 3]);
    expect(ids(moveFrame(entries, 5, -1))).toEqual([1, 2, 3]);
  });

  it("元の配列は変更しない", () => {
    moveFrame(entries, 0, 1);
    expect(ids(entries)).toEqual([1, 2, 3]);
  });
});

describe("removeFrame", () => {
  it("指定したコマだけを外す", () => {
    expect(ids(removeFrame([entry(1), entry(2), entry(3)], 1))).toEqual([1, 3]);
  });

  it("範囲外のindexは何もしない", () => {
    expect(ids(removeFrame([entry(1)], 3))).toEqual([1]);
  });
});
