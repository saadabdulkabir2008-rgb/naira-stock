// Reads just enough of an uploaded file's header to confirm it really is the kind of
// video it claims to be, and to read its duration. No transcoding, no full download:
// a few hundred kilobytes at most.

export type Container = "mp4" | "webm" | "unknown";

export interface MediaProbe {
  container: Container;
  durationSeconds: number | null;
}

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

const u32 = (bytes: Uint8Array, at: number) => {
  if (at + 4 > bytes.length) return null;
  return ((bytes[at] << 24) >>> 0) + ((bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]);
};

const u64 = (bytes: Uint8Array, at: number) => {
  const high = u32(bytes, at);
  const low = u32(bytes, at + 4);
  if (high === null || low === null) return null;
  return high * 4_294_967_296 + low;
};

/** The MP4 file type box must be the very first box. */
export function looksLikeMp4(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp";
}

/** WebM (Matroska) files begin with the EBML magic number. */
export function looksLikeWebm(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}

/**
 * Finds the movie header inside an MP4 byte range. The range may start at a box
 * boundary (the head of the file) or anywhere inside it (the tail of a file whose
 * index sits at the end), so the box is located by a bounded search.
 */
function readMovieHeader(bytes: Uint8Array, wholeFileSize: number): { durationSeconds: number | null; fastStart: boolean } | null {
  let moovAt = -1;
  let mdatAt = -1;
  let offset = 0;
  // Walk top-level boxes from the start for as long as they are well-formed.
  while (offset + 8 <= bytes.length) {
    let size = u32(bytes, offset);
    if (size === null) break;
    const header = size === 1 ? 16 : 8;
    if (size === 1) size = u64(bytes, offset + 8);
    if (size === 0) size = wholeFileSize - offset;
    const type = ascii(bytes, offset + 4, 4);
    if (type === "moov") moovAt = offset;
    if (type === "mdat" && mdatAt === -1) mdatAt = offset;
    if (type === "moov" || size < header) break;
    offset += size;
  }
  if (moovAt === -1) {
    // Not at the start: search for the box type and trust the size written in front of it.
    for (let at = 4; at + 4 <= bytes.length; at += 1) {
      if (bytes[at] === 0x6d && bytes[at + 1] === 0x6f && bytes[at + 2] === 0x6f && bytes[at + 3] === 0x76) {
        const size = u32(bytes, at - 4);
        if (size !== null && size >= 8 && size <= wholeFileSize) {
          moovAt = at - 4;
          break;
        }
      }
    }
  }
  if (moovAt === -1) return null;
  let durationSeconds: number | null = null;
  // The movie header is a child of the movie box.
  let child = moovAt + 8;
  let end = moovAt + (u32(bytes, moovAt) ?? bytes.length - moovAt);
  end = Math.min(end, bytes.length);
  while (child + 8 <= end) {
    let size = u32(bytes, child);
    if (size === null) break;
    const header = size === 1 ? 16 : 8;
    if (size === 1) size = u64(bytes, child + 8);
    if (size === 0) size = end - child;
    if (size < header) break;
    if (ascii(bytes, child + 4, 4) === "mvhd") {
      const data = child + header;
      const version = bytes[data];
      const timescale = version === 1 ? u32(bytes, data + 20) : u32(bytes, data + 12);
      const duration = version === 1 ? u64(bytes, data + 24) : u32(bytes, data + 16);
      if (timescale && duration !== null) durationSeconds = duration / timescale;
      break;
    }
    child += size;
  }
  return { durationSeconds, fastStart: mdatAt === -1 || moovAt < mdatAt };
}

/** Reads the duration from the Info element of a WebM file. */
function readWebmDuration(bytes: Uint8Array): number | null {
  const readVint = (at: number, keepMarker: boolean): { value: number; length: number } | null => {
    if (at >= bytes.length) return null;
    const first = bytes[at];
    if (first === 0) return null; // an unknown-length element cannot be skipped safely
    let length = 1;
    while (length <= 8 && first < (1 << (8 - length))) length += 1;
    if (length > 8 || at + length > bytes.length) return null;
    let value = keepMarker ? first : first & ((1 << (8 - length)) - 1);
    for (let index = 1; index < length; index += 1) value = value * 256 + bytes[at + index];
    return { value, length };
  };
  // Only descend through the two containers that hold the duration.
  const masters = new Set([0x18538067, 0x1549a966]); // Segment, Info
  const walk = (start: number, end: number, depth: number): number | null => {
    let at = start;
    while (at < end && depth < 4) {
      const id = readVint(at, true);
      if (!id) return null;
      const size = readVint(at + id.length, false);
      if (!size) return null;
      const body = at + id.length + size.length;
      if (id.value === 0x4489) {
        // Duration is a big-endian 4- or 8-byte float in nanoseconds.
        const view = new DataView(bytes.buffer, bytes.byteOffset + body, Math.min(8, Math.max(0, bytes.length - body)));
        const nanoseconds = size.value === 4 ? view.getFloat32(0) : size.value === 8 ? view.getFloat64(0) : null;
        return nanoseconds === null ? null : nanoseconds / 1_000_000_000;
      }
      if (masters.has(id.value)) {
        const found = walk(body, size.value === 0 ? end : Math.min(end, body + size.value), depth + 1);
        if (found !== null) return found;
      }
      at = body + size.value;
    }
    return null;
  };
  return walk(0, bytes.length, 0);
}

/**
 * @param head the first bytes of the file
 * @param tail the last bytes of the file, when the head did not contain the index (optional)
 */
export function probeMedia(contentType: string, head: Uint8Array, tail: Uint8Array | null, fileSize: number): MediaProbe {
  if (contentType === "video/webm") {
    if (!looksLikeWebm(head)) return { container: "unknown", durationSeconds: null };
    return { container: "webm", durationSeconds: readWebmDuration(head) };
  }
  if (!looksLikeMp4(head)) return { container: "unknown", durationSeconds: null };
  let header = readMovieHeader(head, fileSize);
  if (!header && tail) header = readMovieHeader(tail, fileSize);
  return { container: "mp4", durationSeconds: header?.durationSeconds ?? null };
}
