import { describe, it, expect } from "vitest";
import { cacheControlFor } from "./static-cache";

describe("cacheControlFor", () => {
  it("lets browsers keep the build's hashed files for a year, since a new build has new names", () => {
    expect(cacheControlFor("/assets/main-CaoZwTvg.js")).toBe("public, max-age=31536000, immutable");
    expect(cacheControlFor("/assets/style-DBiQMNjG.css")).toBe("public, max-age=31536000, immutable");
  });

  it("makes browsers check with the server every time for the page and the files that decide what is new", () => {
    for (const p of ["/", "/index.html", "/eval.html", "/sw.js", "/manifest.webmanifest"]) {
      expect(cacheControlFor(p), p).toBe("no-cache");
    }
  });

  it("also revalidates icons, which keep the same name between builds", () => {
    expect(cacheControlFor("/icon-192.png")).toBe("no-cache");
  });
});
