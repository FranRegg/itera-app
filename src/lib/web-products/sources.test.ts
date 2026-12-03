import { describe, expect, it } from "vitest";
import { pagesFor } from "./sources";

describe("pagesFor", () => {
  it("presentación de apple.com → también su página de specs", () => {
    expect(pagesFor("https://www.apple.com/iphone-18-pro/")).toEqual([
      "https://www.apple.com/iphone-18-pro/",
      "https://www.apple.com/iphone-18-pro/specs/",
    ]);
    expect(pagesFor("https://www.apple.com/ar/ipad-air")).toEqual([
      "https://www.apple.com/ar/ipad-air",
      "https://www.apple.com/ar/ipad-air/specs/",
    ]);
  });
  it("si ya es la de specs u otra página, solo esa", () => {
    expect(pagesFor("https://www.apple.com/ipad-air/specs/")).toEqual(["https://www.apple.com/ipad-air/specs/"]);
    expect(pagesFor("https://www.gsmarena.com/apple_iphone_18_pro-1.php")).toEqual([
      "https://www.gsmarena.com/apple_iphone_18_pro-1.php",
    ]);
  });
});
