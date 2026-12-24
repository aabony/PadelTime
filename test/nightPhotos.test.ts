import { describe, expect, it } from "vitest";
import { fitWithin, nightPhotoKey, nightPhotoUrl } from "../src/shared/nightPhotos";

describe("photos of a night", () => {
  it("shrinks to the longest side and keeps the shape", () => {
    expect(fitWithin(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3024, 4032, 480)).toEqual({ width: 360, height: 480 });
  });
  it("never enlarges a small picture, or loses a very thin one", () => {
    expect(fitWithin(300, 200, 2048)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(10000, 3, 480)).toEqual({ width: 480, height: 1 });
  });
  it("keeps the two sizes apart, under the night they belong to", () => {
    expect(nightPhotoKey("n", "p", "full")).toBe("nights/n/p/full.jpg");
    expect(nightPhotoKey("n", "p", "thumb")).toBe("nights/n/p/thumb.jpg");
    expect(nightPhotoUrl("n", "p", "full")).not.toBe(nightPhotoUrl("n", "p", "thumb"));
  });
});
