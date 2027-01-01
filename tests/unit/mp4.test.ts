import { describe, it, expect } from "vitest";
import { probeMedia, looksLikeMp4, looksLikeWebm } from "../../supabase/functions/_shared/mp4.ts";

const u32 = (value: number) => new Uint8Array([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]);
const u64 = (value: number) => new Uint8Array([...u32(Math.floor(value / 4_294_967_296)), ...u32(value >>> 0)]);
const ascii = (text: string) => new Uint8Array([...text].map((character) => character.charCodeAt(0)));
const concat = (parts: Uint8Array[]) => {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  parts.reduce((offset, part) => (result.set(part, offset), offset + part.length), 0);
  return result;
};
const box = (type: string, ...payload: Uint8Array[]) => {
  const body = concat(payload);
  return concat([u32(8 + body.length), ascii(type), body]);
};

/** The movie header, version 0 (32-bit fields) or version 1 (64-bit fields). */
const mvhd = (version: 0 | 1, timescale: number, duration: number) => {
  const flags = new Uint8Array([version, 0, 0, 0]);
  const times = version === 0 ? concat([u32(0), u32(0)]) : concat([u64(0), u64(0)]);
  return box("mvhd", flags, times, u32(timescale), version === 0 ? u32(duration) : u64(duration));
};
const ftyp = () => box("ftyp", ascii("isom"), u32(512), ascii("isomiso2avc1mp41"));
const moov = (...children: Uint8Array[]) => box("moov", ...children);
const padding = (length: number) => new Uint8Array(length).fill(7);

/** A WebM file: EBML header, then a Segment of unknown length holding Info > Duration. */
const webm = (seconds: number) => {
  const float64 = (value: number) => {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, value);
    return new Uint8Array(view.buffer);
  };
  // An EBML size is a variable-length integer with its marker bit set.
  const sizeOf = (length: number) => (length < 127 ? [0x80 | length] : [0x40 | (length >> 8), length & 255]);
  const sized = (id: number[], ...body: Uint8Array[]) => new Uint8Array([...id, ...sizeOf(body.reduce((total, part) => total + part.length, 0)), ...concat(body)]);
  const duration = sized([0x44, 0x89], float64(seconds * 1_000_000_000));
  const info = sized([0x15, 0x49, 0xa9, 0x66], sized([0x2a, 0xd7, 0xb1], u32(1_000_000)), duration);
  const header = sized([0x1a, 0x45, 0xdf, 0xa3], new Uint8Array([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]));
  const segment = new Uint8Array([0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...info]);
  return concat([header, segment]);
};

describe("media probe", () => {
  it("recognises MP4 and WebM by their file signatures", () => {
    expect(looksLikeMp4(concat([ftyp(), moov(mvhd(0, 1000, 61_230))]))).toBe(true);
    expect(looksLikeMp4(concat([box("free", padding(4)), ftyp()]))).toBe(false); // the type box must come first
    expect(looksLikeWebm(webm(30))).toBe(true);
    expect(looksLikeWebm(new TextEncoder().encode("hello"))).toBe(false);
  });

  it("reads the duration from a file whose index is at the start", () => {
    const file = concat([ftyp(), moov(mvhd(0, 1000, 61_230)), box("mdat", padding(50_000))]);
    expect(probeMedia("video/mp4", file.subarray(0, Math.min(file.length, 262_144)), null, file.length)).toEqual({ container: "mp4", durationSeconds: 61.23 });
  });

  it("reads the duration from a file whose index is at the end, using only the tail", () => {
    const file = concat([ftyp(), box("mdat", padding(300_000)), moov(mvhd(1, 900_00, 5_432_100))]);
    const head = file.subarray(0, 262_144);
    expect(probeMedia("video/mp4", head, null, file.length)).toEqual({ container: "mp4", durationSeconds: null }); // not in the head
    const tail = file.subarray(file.length - 300);
    expect(probeMedia("video/mp4", head, tail, file.length)).toEqual({ container: "mp4", durationSeconds: 60.35666666666667 }); // 5,432,100 ticks at 90,000 per second
  });

  it("treats a file with a video signature but no readable index as a video of unknown duration", () => {
    const broken = concat([ftyp(), padding(1_000)]);
    expect(probeMedia("video/mp4", broken, broken, broken.length)).toEqual({ container: "mp4", durationSeconds: null });
  });

  it("rejects a file that is not the kind of video it claims to be", () => {
    const text = new TextEncoder().encode("This is a spreadsheet saved with a .mp4 name.");
    expect(probeMedia("video/mp4", text, text, text.length)).toEqual({ container: "unknown", durationSeconds: null });
    expect(probeMedia("video/webm", concat([ftyp(), moov(mvhd(0, 1000, 10))]), null, 100)).toEqual({ container: "unknown", durationSeconds: null }); // MP4 sent as WebM
    expect(probeMedia("video/webm", text, text, text.length)).toEqual({ container: "unknown", durationSeconds: null });
  });

  it("reads the duration of a WebM file", () => {
    expect(probeMedia("video/webm", webm(47.5), null, 40)).toEqual({ container: "webm", durationSeconds: 47.5 });
  });

  it("does not throw on truncated files", () => {
    const file = concat([ftyp(), box("moov", u32(0x7fffffff))]).subarray(0, 40);
    expect(() => probeMedia("video/mp4", file, file.subarray(0, 3), 40)).not.toThrow();
    expect(probeMedia("video/mp4", new Uint8Array(2), null, 2)).toEqual({ container: "unknown", durationSeconds: null });
  });
});
