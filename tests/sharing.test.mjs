import assert from "node:assert/strict";
import test from "node:test";
import { cleanCanvasPhoto, isShareablePhoto } from "../lib/photo-content.ts";
import { shareVisibility } from "../lib/sharing.ts";

test("sharing needs an explicit audience", () => {
  for (const value of [undefined, null, false, "", "friends", "PUBLIC"]) {
    assert.equal(shareVisibility(value), null);
  }
  assert.equal(shareVisibility("unlisted"), "unlisted");
  assert.equal(shareVisibility("public"), "public");
});

test("the canvas export removes Exif and APP13 without altering JPEG scan data", () => {
  const hex = (s) => Buffer.from(s, "hex");
  const start = hex("ffd8ffe000104a46494600010100000100010000");
  const scan = hex("ffda0008010100003f0000ff00e1ffd03fffd9");
  const metadata = hex("ffe10008457869660000ffed000600010203");
  const bytes = Buffer.concat([start, metadata, scan]);
  assert.equal(isShareablePhoto(bytes, "image/jpeg"), false);
  const result = cleanCanvasPhoto(bytes, "image/jpeg");
  assert.deepEqual(Buffer.from(result), Buffer.concat([start, scan]));
  assert.equal(isShareablePhoto(result, "image/jpeg"), true);
  assert.equal(cleanCanvasPhoto(bytes.subarray(0, -1), "image/jpeg"), null);
});

test("PNG metadata added by an encoder is removed without changing pixel chunks", () => {
  const original = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const metadata = Buffer.from("00000004655849660001020300000000", "hex");
  const bytes = Buffer.concat([original.subarray(0, 33), metadata, original.subarray(33)]);
  assert.equal(isShareablePhoto(bytes, "image/png"), false);
  const result = cleanCanvasPhoto(bytes, "image/png");
  assert.deepEqual(Buffer.from(result), original);
  assert.equal(isShareablePhoto(result, "image/png"), true);
  assert.equal(cleanCanvasPhoto(bytes.subarray(0, -1), "image/png"), null);
});

test("PNG previews discard optional encoder data, never unrecognized critical chunks", () => {
  const cairo = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAYAAAD/Rn+7AAAABmJLR0QA/wD/AP+gvaeTAAAAGklEQVRIie3BMQEAAADCoPVPbQwfoAAAAH4GDJQAAV9GvKIAAAAASUVORK5CYII=",
    "base64",
  );
  const header = cairo.subarray(0, 33);
  const pixels = cairo.subarray(51);
  const significantBits = Buffer.from("0000000473424954080808087c086488", "hex");
  const critical = Buffer.from("000000045342495408080808857e06de", "hex");
  for (const bytes of [cairo, Buffer.concat([header, significantBits, pixels])]) {
    assert.equal(isShareablePhoto(bytes, "image/png"), false);
    const result = cleanCanvasPhoto(bytes, "image/png");
    assert.ok(result);
    assert.equal(isShareablePhoto(result, "image/png"), true);
    assert.deepEqual(Buffer.from(result), Buffer.concat([header, pixels]));
  }
  const unsupported = Buffer.concat([header, critical, pixels]);
  assert.equal(cleanCanvasPhoto(unsupported, "image/png"), null);
  assert.equal(isShareablePhoto(unsupported, "image/png"), false);
});
