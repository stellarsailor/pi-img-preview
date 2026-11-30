import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";
import { PhotonImage, resize, SamplingFilter } from "@silvia-odwyer/photon-node";
import { compositePixel, fitDimensions } from "./ansi.js";
import { LIMITS, type RGB } from "./config.js";
import { fileStamp } from "./image.js";
import { inspectImage } from "./metadata.js";

const request = workerData as { path: string; stamp: string; background: RGB; edge: number };
let image: PhotonImage | undefined;
let thumbnail: PhotonImage | undefined;

async function readImageBytes(): Promise<Buffer> {
  const file = await open(request.path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const before = await file.stat();
    if (!before.isFile() || before.size < 1 || before.size > LIMITS.fileBytes || fileStamp(before) !== request.stamp) {
      throw new Error("Image file changed or exceeded limits");
    }
    // readFile() can allocate without bound if a file grows after stat().
    const buffer = Buffer.alloc(before.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== before.size || fileStamp(await file.stat()) !== request.stamp) throw new Error("Image file changed");
    return buffer.subarray(0, length);
  } finally {
    await file.close();
  }
}

try {
  const bytes = await readImageBytes();
  const info = inspectImage(bytes);
  image = PhotonImage.new_from_byteslice(bytes);
  if (image.get_width() !== info.width || image.get_height() !== info.height) {
    throw new Error("Decoded dimensions do not match the image header");
  }
  // Composite before filtering so hidden RGB values do not create transparency halos.
  const pixels = image.get_raw_pixels();
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] === 255) continue;
    const [r, g, b] = compositePixel(pixels, offset, request.background);
    pixels[offset] = r; pixels[offset + 1] = g; pixels[offset + 2] = b; pixels[offset + 3] = 255;
  }
  image.free();
  image = undefined;
  image = new PhotonImage(pixels, info.width, info.height);
  // A row holds two pixel rows, so a cell box of `edge` columns and `edge / 2` rows is `edge` x `edge` pixels.
  const edge = Math.min(request.edge, LIMITS.sourceEdge);
  const size = fitDimensions(info.width, info.height, edge, Math.ceil(edge / 2));
  thumbnail = resize(image, size.width, size.height, SamplingFilter.Lanczos3);
  const result = new Uint8Array(thumbnail.get_raw_pixels());
  parentPort?.postMessage({ ...size, pixels: result }, [result.buffer]);
} catch {
  parentPort?.postMessage(undefined);
} finally {
  thumbnail?.free();
  image?.free();
}
