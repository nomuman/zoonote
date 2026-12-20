import { cleanCanvasPhoto } from "./photo-content";

export const maxImageBytes = 3 * 1024 * 1024;
export const imageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function preparePhoto(file: File) {
  if (!imageTypes.has(file.type)) throw new Error("JPEG、PNG、WebPの写真を選んでください。");
  if (!file.size || file.size > maxImageBytes) throw new Error("3MB以下の写真を選んでください。");

  if (typeof createImageBitmap !== "function")
    throw new Error("このブラウザでは写真を加工できません。写真を外して共有してください。");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new Error("写真を開けません。別のファイルを選んでください。");
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("写真を変換できません。このブラウザでは写真を外して共有してください。");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.87));
    if (!blob || !imageTypes.has(blob.type)) throw new Error("写真の変換に失敗しました。");
    if (blob.size > maxImageBytes)
      throw new Error("変換後の写真が3MBを超えました。小さい写真を選んでください。");
    const bytes = cleanCanvasPhoto(new Uint8Array(await blob.arrayBuffer()), blob.type);
    if (!bytes)
      throw new Error("撮影情報を除けませんでした。別の写真を選ぶか、写真を外して共有してください。");
    return new File([bytes], "photo." + imageTypes.get(blob.type), { type: blob.type });
  } finally {
    bitmap.close();
  }
}
