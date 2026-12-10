import { describe, expect, it } from "vitest";
import { checkCropSize, outputSize } from "./image-crop";

describe("checkCropSize", () => {
  it("обложка: рекомендуемый размер и больше — без замечаний", () => {
    expect(checkCropSize("cover", 1600, 900)).toBe("ok");
    expect(checkCropSize("cover", 1280, 720)).toBe("ok");
  });
  it("обложка: от 640×360 до 1280×720 — нечётко, но можно", () => {
    expect(checkCropSize("cover", 1000, 563)).toBe("blurry");
    expect(checkCropSize("cover", 640, 360)).toBe("blurry");
  });
  it("обложка: меньше 640×360 — нельзя", () => {
    expect(checkCropSize("cover", 600, 338)).toBe("tooSmall");
  });
  it("аватар: пороги 400 и 128", () => {
    expect(checkCropSize("avatar", 400, 400)).toBe("ok");
    expect(checkCropSize("avatar", 300, 300)).toBe("blurry");
    expect(checkCropSize("avatar", 100, 100)).toBe("tooSmall");
  });
  it("запас в 1 px на округление", () => {
    expect(checkCropSize("cover", 639, 359)).toBe("blurry");
    expect(checkCropSize("avatar", 399, 399)).toBe("ok");
  });
});

describe("outputSize", () => {
  it("большую область уменьшает до предела, пропорции сохраняет", () => {
    expect(outputSize("cover", 3200, 1800)).toEqual({ width: 1600, height: 900 });
    expect(outputSize("avatar", 2000, 2000)).toEqual({ width: 512, height: 512 });
  });
  it("маленькую не увеличивает", () => {
    expect(outputSize("cover", 800, 450)).toEqual({ width: 800, height: 450 });
  });
});
