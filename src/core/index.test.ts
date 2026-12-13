import { describe, expect, it, vi } from "vitest";
import { caller, params, QueriaError, toCamel } from "./index.js";

class TestError extends QueriaError {}

const ok = (body: unknown) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body)));

describe("params", () => {
  it("writes names in snake_case, repeats arrays and leaves out undefined", () => {
    expect(String(params({ excludeType: ["a", "b"], lat: 35.6, lng: undefined }))).toBe("exclude_type=a&exclude_type=b&lat=35.6");
  });
});

describe("toCamel", () => {
  it("renames keys at every depth and keeps values", () => {
    expect(toCamel({ next_page_token: null, places: [{ place_id: "x", type_label: "a_b" }] })).toEqual({
      nextPageToken: null,
      places: [{ placeId: "x", typeLabel: "a_b" }],
    });
  });
});

describe("caller", () => {
  it("sends a browser key in the URL", async () => {
    const f = ok({});
    await caller("https://x.test", TestError, { key: "qa_k", fetch: f as unknown as typeof fetch }).get("/v1/a");
    const [url, init] = f.mock.calls[0] ?? [];
    expect(new URL(String(url)).searchParams.get("key")).toBe("qa_k");
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
  });

  it("sends a server key as a bearer token", async () => {
    const f = ok({});
    await caller("https://x.test", TestError, { key: "qk_k", fetch: f as unknown as typeof fetch }).get("/v1/a");
    const [url, init] = f.mock.calls[0] ?? [];
    expect(new URL(String(url)).searchParams.has("key")).toBe(false);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer qk_k");
  });

  it("posts the body in snake_case and returns camelCase", async () => {
    const f = ok({ result_count: 1 });
    const out = await caller("https://x.test", TestError, { fetch: f as unknown as typeof fetch }).post("/v1/b", { placeIds: ["a"] });
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({ place_ids: ["a"] });
    expect(out).toEqual({ resultCount: 1 });
  });

  it("throws the API's error as the API's class", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { code: "rate_limited", message: "slow down" } }), { status: 429 }));
    const err = await caller("https://x.test", TestError, { fetch: f as unknown as typeof fetch }).get("/v1/a").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TestError);
    expect(err).toMatchObject({ status: 429, code: "rate_limited", name: "TestError" });
  });
});
