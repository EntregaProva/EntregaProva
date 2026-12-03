import { describe, expect, it } from "vitest";
import { cropFromCover } from "./proofCrop.ts";

describe("recorte com object-fit: cover", () => {
  it("desconta as laterais ocultas de um vídeo horizontal no preview vertical", () => {
    const crop = cropFromCover({ x: 30, y: 100, width: 300, height: 400 },
      { x: 60, y: 250, width: 240, height: 100 }, { width: 1920, height: 1080 });
    expect(crop.x * 1920).toBeCloseTo(636);
    expect(crop.y * 1080).toBeCloseTo(405);
    expect(crop.width * 1920).toBeCloseTo(648);
    expect(crop.height * 1080).toBeCloseTo(270);
  });

  it("desconta o topo e a base ocultos de um vídeo vertical no preview horizontal", () => {
    const crop = cropFromCover({ x: 0, y: 0, width: 400, height: 300 },
      { x: 0, y: 75, width: 400, height: 150 }, { width: 1080, height: 1920 });
    expect(crop.x).toBe(0);
    expect(crop.width).toBe(1);
    expect(crop.y * 1920).toBeCloseTo(757.5);
    expect(crop.height * 1920).toBeCloseTo(405);
  });
});
