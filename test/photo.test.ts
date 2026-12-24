import { describe, expect, it } from "vitest";
import { MAX_ZOOM, clampCrop, cropSide, isJpeg, ownPhoto, photoPath, startCrop } from "../src/shared/photo";

describe("ownPhoto", () => {
  it("accepts an address we made and nothing else", () => {
    const mine = photoPath("3f0c2a4e-1b1d-4a53-9a55-0d8b6f1f2a10");
    expect(ownPhoto(mine)).toBe(mine);
    for (const other of [null, undefined, "", "https://example.com/x.jpg", "javascript:alert(1)", "/api/photos/../me", `${mine}?x=1`, `https://example.com${mine}`]) {
      expect(ownPhoto(other)).toBeNull();
    }
  });
});

describe("isJpeg", () => {
  it("goes by the first bytes", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isJpeg(new TextEncoder().encode("<svg onload=alert(1)>"))).toBe(false);
    expect(isJpeg(new Uint8Array())).toBe(false);
  });
});

describe("crop", () => {
  it("starts on the largest square in the middle", () => {
    expect(startCrop(3000, 4000)).toEqual({ x: 1500, y: 2000, zoom: 1 });
    expect(cropSide(3000, 4000, 1)).toBe(3000);
    expect(cropSide(3000, 4000, 2)).toBe(1500);
  });

  it("never leaves the picture", () => {
    // Portrait at zoom 1: no room sideways, 500 up or down.
    expect(clampCrop({ x: -900, y: 0, zoom: 1 }, 3000, 4000)).toEqual({ x: 1500, y: 1500, zoom: 1 });
    expect(clampCrop({ x: 9999, y: 9999, zoom: 1 }, 3000, 4000)).toEqual({ x: 1500, y: 2500, zoom: 1 });
    // Zooming back out from a corner pulls the window in again.
    expect(clampCrop({ x: 100, y: 100, zoom: 4 }, 400, 400)).toEqual({ x: 100, y: 100, zoom: 4 });
    expect(clampCrop({ x: 100, y: 100, zoom: 1 }, 400, 400)).toEqual({ x: 200, y: 200, zoom: 1 });
  });

  it("keeps the zoom in range", () => {
    expect(clampCrop({ x: 50, y: 50, zoom: 0.2 }, 100, 100).zoom).toBe(1);
    expect(clampCrop({ x: 50, y: 50, zoom: 99 }, 100, 100).zoom).toBe(MAX_ZOOM);
  });
});
