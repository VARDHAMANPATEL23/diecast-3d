import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearWikiCache, getCar, searchCars, WikiError } from "@/lib/wiki";

describe("wiki client", () => {
  beforeEach(() => {
    clearWikiCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects queries shorter than 2 chars or longer than 100 chars", async () => {
    await expect(searchCars("a")).rejects.toMatchObject({ code: "INVALID_QUERY" });
    await expect(searchCars("x".repeat(101))).rejects.toMatchObject({ code: "INVALID_QUERY" });
  });

  it("parses search results from Hot Wheels Wiki JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          query: {
            search: [
              {
                pageid: 101,
                title: "The Dark Knight Batmobile",
                snippet: "Armored <span>Tumbler</span> casting <script>alert(1)</script>",
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await searchCars("Batmobile");
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe("The Dark Knight Batmobile");
    // Plain text only — no HTML tags or script tags preserved
    expect(results[0].snippet).not.toContain("<");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("https://hotwheels.fandom.com/api.php");
    expect(String(url)).toContain("format=json");
    expect((init as RequestInit).headers).toMatchObject({
      "User-Agent": expect.stringContaining("Diecast3DViewer"),
    });
  });

  it("handles empty search results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ query: { search: [] } }), { status: 200 }),
      ),
    );
    const results = await searchCars("NonexistentCastingXYZ");
    expect(results).toEqual([]);
  });

  it("maps timeouts to typed WikiError TIMEOUT", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("The operation timed out", "TimeoutError")),
    );
    await expect(searchCars("Batmobile")).rejects.toBeInstanceOf(WikiError);
    await expect(searchCars("Batmobile")).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("maps HTTP 500 to typed WikiError UPSTREAM_ERROR", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Server Error", { status: 500 })),
    );
    await expect(searchCars("Batmobile")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("parses car details wikitext and handles missing infobox fields safely", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            parse: {
              title: "The Dark Knight Batmobile",
              wikitext: {
                "*": `{{Car
|name = The Dark Knight Batmobile
|series = [[Batman]]
|number = JJL13-N7C5
|color = Matte Black
|year = 2026
}}
The '''Tumbler''' from ''The Dark Knight''.<ref>note</ref>`,
              },
              images: ["Tumbler.jpg"],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            query: {
              pages: {
                "101": {
                  thumbnail: {
                    source: "https://static.wikia.nocookie.net/hotwheels/images/tumbler.jpg",
                  },
                },
              },
            },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const car = await getCar("The Dark Knight Batmobile");
    expect(car.title).toBe("The Dark Knight Batmobile");
    expect(car.modelNumber).toBe("JJL13-N7C5");
    expect(car.series).toBe("Batman");
    expect(car.designer).toBeNull();
    expect(car.summary).toContain("Tumbler");
    expect(car.summary).not.toContain("<ref>");
    expect(car.thumbnailUrl).toContain("tumbler.jpg");
    expect(car.sourceUrl).toBe("https://hotwheels.fandom.com/wiki/The_Dark_Knight_Batmobile");
    expect(car.attribution).toContain("Hot Wheels Wiki");
  });
});
