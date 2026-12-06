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
