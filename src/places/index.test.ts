import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { type Photo, places, PlacesError } from "./index.js";

const ok = (body: unknown) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status: 200 }));

describe("places", () => {
  it("sends the key and the query", async () => {
    const f = ok({ results: [], source: {} });
    await places({ browserKey: "qa_test", fetch: f }).autocomplete({ q: "すたば", latitude: 35.69, longitude: 139.7, excludeType: ["bus_stop"] });
    const url = new URL(String(f.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe("https://places.queria.io/v1/autocomplete");
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: "すたば", latitude: "35.69", longitude: "139.7", exclude_type: "bus_stop", key: "qa_test" });
  });

  it("requests a language explicitly and reads search results", async () => {
    const f = ok({ results: [{ place_id: "station" }], source: {} });
    const { results } = await places({ fetch: f }).search({ q: "Tokyo", language: "en" });
    expect(new URL(String(f.mock.calls[0]?.[0])).searchParams.get("language")).toBe("en");
    expect(results[0].placeId).toBe("station");
  });

  it("writes bbox and the cursor as the API takes them", async () => {
    const f = ok({ results: [{ distance: 12 }], next_cursor: null, source: {} });
    const { results } = await places({ fetch: f }).nearby({ bbox: [139.69, 35.68, 139.71, 35.7], cursor: "10" });
    const url = new URL(String(f.mock.calls[0]?.[0]));
    expect(results[0].distance).toBe(12);
    expect(url.searchParams.get("bbox")).toBe("139.69,35.68,139.71,35.7");
    expect(url.searchParams.get("cursor")).toBe("10");
    expect(url.searchParams.has("key")).toBe(false);
  });

  it("omits include by default and for an empty list", async () => {
    const f = ok({ place: { place_id: "a" }, source: {} });
    const api = places({ fetch: f });
    const { place } = await api.place("a");
    await api.place("a", { include: [] });
    for (const [url] of f.mock.calls) expect(new URL(String(url)).search).toBe("");
    expect(place).not.toHaveProperty("photos");
    expectTypeOf(place.photos).toEqualTypeOf<Photo[] | null | undefined>();
  });

  it("requests detail groups once and keeps null values for missing data", async () => {
    const f = ok({ place: { lines: ["山手線"], photos: null, wikidata_id: null }, source: {} });
    const { place } = await places({ fetch: f }).place("a", { language: "en", include: ["lines", "photos", "wikidata"] });
    const params = new URL(String(f.mock.calls[0][0])).searchParams;
    expect(params.getAll("include")).toEqual(["lines,photos,wikidata"]);
    expect(params.get("language")).toBe("en");
    expect(place).toEqual({ lines: ["山手線"], photos: null, wikidataId: null });
  });

  it("posts only the IDs of a batch and selects detail groups in the query", async () => {
    const f = ok({ results: [], source: {} });
    await places({ fetch: f }).batch(["a", "b"], { language: "en", include: ["contact", "industry"] });
    const params = new URL(String(f.mock.calls[0][0])).searchParams;
    expect(params.getAll("include")).toEqual(["contact,industry"]);
    expect(params.get("language")).toBe("en");
    const init = f.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ place_ids: ["a", "b"] });
  });

  it("throws the API's error code", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { code: "invalid_key", message: "API キーが正しくありません" } }), { status: 401 }));
    const err = await places({ fetch: f as unknown as typeof fetch }).place("x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlacesError);
    expect(err).toMatchObject({ status: 401, code: "invalid_key" });
  });
});

describe("responses", () => {
  it("throws when a successful response is not JSON", async () => {
    const f = vi.fn(async () => new Response("<html></html>", { status: 200 }));
    const err = await places({ fetch: f as unknown as typeof fetch }).place("x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlacesError);
  });
});

describe("places on a server", () => {
  it("asks for more than 100 IDs 100 at a time and keeps their order", async () => {
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      const ids = (JSON.parse(String(init?.body)) as { place_ids: string[] }).place_ids;
      return new Response(JSON.stringify({ results: ids.map((id) => ({ place: { place_id: id }, source: { version: "v" } })), source: { version: "v" } }));
    });
    const ids = Array.from({ length: 250 }, (_, i) => `id${i}`);
    const { results } = await places({ fetch: f as unknown as typeof fetch }).batch(ids);
    expect(f).toHaveBeenCalledTimes(3);
    expect(results.every((r) => "place" in r && r.source.version === "v")).toBe(true);
    expect(results.map((r) => ("place" in r ? r.place.placeId : null))).toEqual(ids);
  });

  it("keeps the attribution of every call and the caller's headers", async () => {
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      const ids = (JSON.parse(String(init?.body)) as { place_ids: string[] }).place_ids;
      const attribution = ids[0] === "id0" ? "A / C" : "B / C";
      return new Response(JSON.stringify({ results: [], source: { dataset: "d", version: "v", attribution } }));
    });
    const ids = Array.from({ length: 150 }, (_, i) => `id${i}`);
    const { source } = await places({ fetch: f as unknown as typeof fetch }).batch(ids, {}, { headers: { "X-Test": "1" } });
    expect(source.attribution).toBe("A / C / B");
    const headers = new Headers(f.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-test")).toBe("1");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("follows next_cursor through every page", async () => {
    const f = vi.fn(async (url: string) => {
      const token = new URL(url).searchParams.get("cursor");
      return new Response(JSON.stringify({ results: [{ name: token ?? "0" }], next_cursor: token === null ? "10" : null, source: {} }));
    });
    const names: string[] = [];
    for await (const page of places({ fetch: f as unknown as typeof fetch }).nearbyPages({ latitude: 35.68, longitude: 139.77 })) {
      names.push(...page.results.map((p) => p.name));
    }
    expect(names).toEqual(["0", "10"]);
  });
});
