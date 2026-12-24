import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { companyResolver, type ForwardResponse } from "./index.js";

describe("company-resolver", () => {
  it("returns a forward response for each batch query", async () => {
    const source = { dataset: "companies", version: "1", attribution: "test" };
    const answer = { status: "candidates", same_name_count: null, results: [{ legal_entity_number: "1000000000001" }], source };
    const f = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json(String(url).endsWith("/forward/batch") ? { results: [answer], source } : answer),
    );
    const api = companyResolver({ fetch: f });
    const query = { name: "A", address: "B", limit: 1 };
    const single = await api.forward(query);
    const batch = await api.forwardBatch({ queries: [query] });
    expect(f.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ queries: [query] }));
    expectTypeOf(batch.results).toEqualTypeOf<ForwardResponse[]>();
    expect(batch.results).toEqual([single]);
    expect(single.status).toBe("candidates");
    expect(single.results[0]?.legalEntityNumber).toBe("1000000000001");
  });

  it("reads autocomplete suggestions from results", async () => {
    const api = companyResolver({ fetch: async () => Response.json({ results: [{ name: "A" }] }) });
    expect((await api.autocomplete({ name: "A" })).results[0]?.name).toBe("A");
  });
});

describe("company-resolver jobs", () => {
  it("posts the CSV as it is and reads the result as text", async () => {
    const f = vi.fn(async (url: string, _init?: RequestInit) =>
      url.includes("/result")
        ? new Response("name,status\nA,matched\n", { headers: { "Content-Type": "text/csv" } })
        : new Response(JSON.stringify({ id: "j", status: "running", processed_rows: 0 }), { status: 202 }),
    );
    const api = companyResolver({ fetch: f as unknown as typeof fetch });
    const job = await api.createJob("name\nA\n", { nameColumn: "name", encoding: "shift_jis" });
    expect(job.processedRows).toBe(0);
    const [url, init] = f.mock.calls[0] ?? [];
    expect(new URL(String(url)).search).toBe("?name_column=name&encoding=shift_jis");
    expect(init?.body).toBe("name\nA\n");
    expect(new Headers(init?.headers).get("content-type")).toBe("text/csv");
    expect(await api.jobResult("j")).toBe("name,status\nA,matched\n");
  });

  it("throws the API's error when the result is not ready", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { code: "job_running", message: "The job has not finished" } }), { status: 409 }));
    const err = await companyResolver({ fetch: f as unknown as typeof fetch }).jobResult("j").catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 409, code: "job_running" });
  });
});
