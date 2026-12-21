import { maxBackupBytes } from "./backup.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const signature = encoder.encode("ZooNote\0");
const version = 1;
const saltStart = signature.length + 1;
const nonceStart = saltStart + 16;
const headerSize = nonceStart + 12;
const tagSize = 16;
export const maxFileBytes = maxBackupBytes + headerSize + tagSize;

const tooLarge = "ファイルが大きすぎます。20 MB以下のバックアップを選んでください。";
export const unsupported =
  "このブラウザではパスワード保護を使えません。HTTPSで開くか、別のブラウザをお試しください。";

export function canProtect() {
  return Boolean(globalThis.crypto?.subtle);
}

async function cipher(header: Uint8Array<ArrayBuffer>, password: string, usage: "encrypt" | "decrypt") {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password.normalize("NFC")),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600_000, salt: header.subarray(saltStart, nonceStart) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
  return {
    key,
    params: {
      name: "AES-GCM",
      iv: header.subarray(nonceStart),
      additionalData: header,
      tagLength: tagSize * 8,
    },
  };
}

export async function protectBackup(raw: string, password: string) {
  if (!canProtect()) throw new Error(unsupported);
  if (Array.from(password.normalize("NFC").trim()).length < 12)
    throw new Error("パスワードは前後の空白を除いて12文字以上にしてください。");
  const data = encoder.encode(raw);
  if (data.byteLength > maxBackupBytes) throw new Error(tooLarge);
  const header = new Uint8Array(headerSize);
  header.set(signature);
  header[signature.length] = version;
  crypto.getRandomValues(header.subarray(saltStart));
  const { key, params } = await cipher(header, password, "encrypt");
  const encrypted = await crypto.subtle.encrypt(params, key, data);
  const file = new Uint8Array(headerSize + encrypted.byteLength);
  file.set(header);
  file.set(new Uint8Array(encrypted), headerSize);
  return file.buffer;
}

export async function readBackupFile(file: ArrayBuffer, password?: string) {
  const bytes = new Uint8Array(file);
  if (file.byteLength > maxFileBytes) throw new Error(tooLarge);
  if (!signature.every((value, i) => value === bytes[i])) {
    if (file.byteLength > maxBackupBytes) throw new Error(tooLarge);
    return decoder.decode(file);
  }
  if (file.byteLength <= headerSize + tagSize)
    throw new Error("ファイルが壊れています。保存した元のファイルを選んでください。");
  if (bytes[signature.length] !== version)
    throw new Error("このバージョンのバックアップには対応していません。");
  if (!canProtect()) throw new Error(unsupported);
  if (password === undefined) return null;
  const header = bytes.subarray(0, headerSize);
  const { key, params } = await cipher(header, password, "decrypt");
  try {
    return decoder.decode(await crypto.subtle.decrypt(params, key, bytes.subarray(headerSize)));
  } catch {
    throw new Error("ファイルを開けません。パスワードとファイルをご確認ください。");
  }
}
