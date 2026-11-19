import { PhotonImage } from "@silvia-odwyer/photon-node";
import type { Raster } from "../src/image.js";

export function raster(width = 2, height = 2, rgba = [255, 0, 0, 255]): Raster {
  return { width, height, pixels: Uint8Array.from(Array.from({ length: width * height }, () => rgba).flat()) };
}

export function encoded(format: "png" | "jpeg" | "webp" = "png", image = raster()): Buffer {
  const photon = new PhotonImage(image.pixels, image.width, image.height);
  try {
    return Buffer.from(format === "jpeg" ? photon.get_bytes_jpeg(85) :
      format === "webp" ? photon.get_bytes_webp() : photon.get_bytes());
  } finally {
    photon.free();
  }
}

export function animatedGif(): Buffer {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0];
  return Buffer.concat([
    Buffer.from("GIF89a", "ascii"),
    Buffer.from([1, 0, 1, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 255]),
    Buffer.from([...frame, 2, 2, 0x44, 0x01, 0]),
    Buffer.from([...frame, 2, 2, 0x4c, 0x01, 0]),
    Buffer.from([0x3b]),
  ]);
}

export const stripAnsi = (text: string): string => text.replace(/\x1b\[[\d;]*m/g, "");
