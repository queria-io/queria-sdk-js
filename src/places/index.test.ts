import { describe, expect, it, vi } from "vitest";
import { params, places, PlacesError } from "./index.js";

const ok = (body: unknown) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status: 200 }));

describe("params", () => {
  it("repeats an array's name and leaves undefined out", () => {
    expect(String(params({ type: ["cafe", "bakery"], lat: 35.6, lng: undefined }))).toBe("type=cafe&type=bakery&lat=35.6");
  });
});

describe("places", () => {
  it("sends the key and the query", async () => {
    const f = ok({ places: [], source: {} });
    await places({ key: "qa_test", fetch: f as unknown as typeof fetch }).autocomplete({ q: "すたば", lat: 35.69, lng: 139.7, excludeType: ["bus_stop"] });
    const url = new URL(String(f.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe("https://places.queria.io/v1/autocomplete");
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: "すたば", lat: "35.69", lng: "139.7", exclude_type: "bus_stop", key: "qa_test" });
  });

  it("writes bbox and the page token as the API takes them", async () => {
    const f = ok({ places: [], next_page_token: null, source: {} });
    await places({ fetch: f as unknown as typeof fetch }).nearby({ bbox: [139.69, 35.68, 139.71, 35.7], pageToken: "10" });
    const url = new URL(String(f.mock.calls[0]?.[0]));
    expect(url.searchParams.get("bbox")).toBe("139.69,35.68,139.71,35.7");
    expect(url.searchParams.get("page_token")).toBe("10");
    expect(url.searchParams.has("key")).toBe(false);
  });

  it("posts the IDs of a batch", async () => {
    const f = ok({ results: [], source: {} });
    await places({ fetch: f as unknown as typeof fetch }).batch(["a", "b"]);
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
      return new Response(JSON.stringify({ results: ids.map((id) => ({ place: { place_id: id } })), source: { version: "v" } }));
    });
    const ids = Array.from({ length: 250 }, (_, i) => `id${i}`);
    const { results } = await places({ fetch: f as unknown as typeof fetch }).batch(ids);
    expect(f).toHaveBeenCalledTimes(3);
    expect(results.map((r) => ("place" in r ? r.place.place_id : null))).toEqual(ids);
  });

  it("keeps the attribution of every call and the caller's headers", async () => {
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      const ids = (JSON.parse(String(init?.body)) as { place_ids: string[] }).place_ids;
      const attribution = ids[0] === "id0" ? ["A"] : ["B"];
      return new Response(JSON.stringify({ results: [], source: { dataset: "d", version: "v", attribution } }));
    });
    const ids = Array.from({ length: 150 }, (_, i) => `id${i}`);
    const { source } = await places({ fetch: f as unknown as typeof fetch }).batch(ids, { headers: { "X-Test": "1" } });
    expect(source.attribution).toEqual(["A", "B"]);
    const headers = new Headers(f.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-test")).toBe("1");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("follows next_page_token through every page", async () => {
    const f = vi.fn(async (url: string) => {
      const token = new URL(url).searchParams.get("page_token");
      return new Response(JSON.stringify({ places: [{ name: token ?? "0" }], next_page_token: token === null ? "10" : null, source: {} }));
    });
    const names: string[] = [];
    for await (const page of places({ fetch: f as unknown as typeof fetch }).nearbyPages({ lat: 35.68, lng: 139.77 })) {
      names.push(...page.places.map((p) => p.name));
    }
    expect(names).toEqual(["0", "10"]);
  });
});
