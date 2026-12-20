const pngChunks = new Set(["IHDR", "PLTE", "IDAT", "tRNS", "IEND", "pHYs", "gAMA", "cHRM", "sRGB", "iCCP"]);
const webpChunks = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"]);

export function isShareablePhoto(bytes: Uint8Array, type: string) {
  const size = bytes.byteLength;
  if (size < 20) return false;
  if (type === "image/jpeg") return isCameraMetadataFreeJpeg(bytes);
  const nameAt = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4));
  const view = new DataView(bytes.buffer, bytes.byteOffset, size);

  if (type === "image/png") {
    if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a || nameAt(12) !== "IHDR")
      return false;
    let hasPixels = false;
    for (let i = 8; i + 12 <= size; ) {
      const length = view.getUint32(i);
      const name = nameAt(i + 4);
      if (!pngChunks.has(name)) return false;
      i += length + 12;
      if (name === "IDAT" && length > 0) hasPixels = true;
      if (name === "IEND") return hasPixels && length === 0 && i === size;
    }
    return false;
  }

  if (
    type !== "image/webp" ||
    nameAt(0) !== "RIFF" ||
    nameAt(8) !== "WEBP" ||
    view.getUint32(4, true) !== size - 8
  )
    return false;
  let i = 12;
  let hasPixels = false;
  while (i + 8 <= size) {
    const name = nameAt(i);
    const length = view.getUint32(i + 4, true);
    if (!webpChunks.has(name) || !length) return false;
    if (name === "VP8 " || name === "VP8L") hasPixels = true;
    i += 8 + length + (length % 2);
  }
  return hasPixels && i === size;
}

function isCameraMetadataFreeJpeg(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let scan = false;
  for (let i = 2; i < bytes.length; ) {
    if (bytes[i++] !== 0xff) {
      if (scan) continue;
      return false;
    }
    while (bytes[i] === 0xff) i++;
    const marker = bytes[i++];
    if (marker === 0xd9) return scan && i === bytes.length;
    if (scan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
    if (marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2)) return false;
    if (i + 2 > bytes.length) return false;
    const length = bytes[i] * 256 + bytes[i + 1];
    if (length < 2 || i + length > bytes.length) return false;
    if (marker === 0xda) scan = true;
    i += length;
  }
  return false;
}
