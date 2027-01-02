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
    expect(toCamel({ next_cursor: null, results: [{ place_id: "x", type_label: "a_b" }] })).toEqual({
      nextCursor: null,
      results: [{ placeId: "x", typeLabel: "a_b" }],
    });
  });
});

describe("caller", () => {
  it("sends a browser key in the URL", async () => {
    const f = ok({});
    await caller("https://x.test", TestError, { browserKey: "qa_k", fetch: f as unknown as typeof fetch }).get("/v1/a");
    const [url, init] = f.mock.calls[0] ?? [];
    expect(new URL(String(url)).searchParams.get("key")).toBe("qa_k");
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
  });

  it("rejects conflicting credentials and non-API browser keys", () => {
    expect(() => caller("https://x.test", TestError, { key: "qa_private", browserKey: "qa_page" })).toThrow(TypeError);
    expect(() => caller("https://x.test", TestError, { browserKey: "token" })).toThrow(TypeError);
  });

  it.each(["qa_k", "qk_k"])("sends a server key as a bearer token for GET, POST and text", async (key) => {
    const f = ok({});
    const api = caller("https://x.test", TestError, { key, fetch: f as unknown as typeof fetch });
    await api.get("/v1/a", { key: "ignored" });
    await api.post("/v1/b", {});
    await api.text("/v1/c");
    expect(f).toHaveBeenCalledTimes(3);
    for (const [url, init] of f.mock.calls) {
      expect(new URL(String(url)).searchParams.has("key")).toBe(false);
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + key);
    }
  });

  it.each([{ key: "qa_server" }, { browserKey: "qa_page" }])("rejects per-request credentials that conflict with the client's key", async (options) => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = caller("https://x.test", TestError, { ...options, fetch });
    await expect(client.get("/v1/a", {}, { headers: { authorization: "Bearer previous" } })).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps a replacement key separate after expiry and reports origin denial without retry", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({error: {code:"key_expired"}}, {status:401}))
      .mockResolvedValueOnce(Response.json({ok:true}))
      .mockResolvedValueOnce(Response.json({error: {code:"origin_not_allowed"}}, {status:403}));
    const previous = caller("https://x.test", TestError, { key: "qa_previous", fetch });
    const next = caller("https://x.test", TestError, { key: "qa_next", fetch });
    const page = caller("https://x.test", TestError, { browserKey: "qa_page", fetch });
    await expect(previous.get("/v1/a")).rejects.toMatchObject({status:401, code:"key_expired"});
    await expect(next.get("/v1/a")).resolves.toEqual({ok:true});
    await expect(page.get("/v1/a")).rejects.toMatchObject({status:403, code:"origin_not_allowed"});
    expect(fetch.mock.calls.map(([url, init]) => [String(url), new Headers(init?.headers).get("authorization")])).toEqual([
      ["https://x.test/v1/a", "Bearer qa_previous"],
      ["https://x.test/v1/a", "Bearer qa_next"],
      ["https://x.test/v1/a?key=qa_page", null],
    ]);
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
