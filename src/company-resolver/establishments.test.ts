import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { companyResolver, type EstablishmentResponse, type SiteJobOptions, type SiteResultColumn } from "./index.js";

const query = {
  serviceCode: "110",
  establishmentNumber: "01A0000001",
  asOf: "2026-06-30",
  name: "○○ & □□",
  address: "○○市",
};

describe("establishment operators", () => {
  it("keeps leading zeroes and letters and separates the ledger from name evidence", async () => {
    const f = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({
        status: "candidates",
        candidates: ["9000000000000"],
        relation: {
          reason: "prior", observed_on: "2025-12-31", next_check_on: "2026-06-30",
          observed_dates: ["2025-12-31"], legal_entity_number: "9000000000000", corporate_name: null,
          source_url: "https://example.org/ledger", source_sha256: "a".repeat(64),
        },
        conflict: false,
        name_search: { status: "not_found", same_name_count: 0, results: [] },
        operator_version: "ledger-1",
        version: null,
        attribution: ["ledger", "names"],
      }),
    );
    const { signal } = new AbortController();
    const result = await companyResolver({ fetch: f }).resolveEstablishment(query, { signal });
    const [url, init] = f.mock.calls[0];
    const parsed = new URL(String(url));
    expect(parsed.pathname).toBe("/v1/establishments/resolve");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      service_code: query.serviceCode, establishment_number: query.establishmentNumber,
      as_of: query.asOf, name: query.name, address: query.address,
    });
    expect(init?.signal).toBe(signal);
    expectTypeOf(result).toEqualTypeOf<EstablishmentResponse>();
    expect(result).toMatchObject({
      status: "candidates", conflict: false, operatorVersion: "ledger-1", version: null,
      nameSearch: { sameNameCount: 0 }, attribution: ["ledger", "names"],
      relation: {
        reason: "prior", legalEntityNumber: "9000000000000", corporateName: null,
        observedDates: ["2025-12-31"], nextCheckOn: query.asOf,
        sourceSha256: "a".repeat(64), sourceUrl: "https://example.org/ledger",
      },
    });
  });

  it.each(["municipal", "related_service"])("keeps %s evidence separate from direct observations", async (reason) => {
    const number = "9000000000000";
    const api = companyResolver({ fetch: async () => Response.json({
      status: "candidates", candidates: [number],
      relation: {
        reason, observed_on: "2025-12-31", next_check_on: "2026-06-30",
        legal_entity_number: number, corporate_name: "○○法人",
        source_url: "https://example.org/ledger", source_sha256: "b".repeat(64),
        ...(reason === "municipal" && { owner_basis: "same_city" }),
        ...(reason === "related_service" && { supporting_service_code: "011" }),
      },
      conflict: false, name_search: { status: "not_found", same_name_count: 0, results: [] },
      operator_version: "ledger-2", version: "names-1", attribution: ["ledger"],
    }) });
    const { relation } = await api.resolveEstablishment(query);
    expect(relation).toMatchObject({ reason, legalEntityNumber: number, corporateName: "○○法人" });
    expect(relation).not.toHaveProperty("observedDates");
    if (relation.reason === "related_service") {
      expectTypeOf(relation.supportingServiceCode).toEqualTypeOf<string>();
      expect(relation.supportingServiceCode).toBe("011");
    } else {
      expect(relation).not.toHaveProperty("supportingServiceCode");
      expect(relation).toHaveProperty("ownerBasis", "same_city");
    }
  });

  it("keeps notice details separate from name candidates and operator observations", async () => {
    const api = companyResolver({ fetch: async () => Response.json({
      status: "not_found", candidates: [],
      relation: {
        reason: "notice_review", notice_action: "closed", effective_on: "2026-05-01",
        published_on: "2026-05-08", source_url: "https://example.org/notice", source_sha256: "c".repeat(64),
      },
      conflict: false, name_search: { status: "not_found", same_name_count: 0, results: [] },
      operator_version: "ledger-3", version: "names-1", attribution: ["notice"],
    }) });
    const { relation } = await api.resolveEstablishment(query);
    if (relation.reason !== "notice_review") throw new Error("Missing notice");
    expectTypeOf(relation.noticeAction).toEqualTypeOf<"designated" | "closed" | "suspended" | "resumed" | "conflict">();
    expectTypeOf(relation).not.toHaveProperty("legalEntityNumber");
    expectTypeOf(relation).not.toHaveProperty("observedOn");
    expect(relation).toEqual({
      reason: "notice_review", noticeAction: "closed", effectiveOn: "2026-05-01",
      publishedOn: "2026-05-08", sourceUrl: "https://example.org/notice", sourceSha256: "c".repeat(64),
    });
  });

  it("preserves a missing observation without inventing an operator", async () => {
    const api = companyResolver({ fetch: async () => Response.json({
      status: "not_found", candidates: [], relation: { reason: "no_snapshot" },
      conflict: false, name_search: { status: "not_found", same_name_count: 0, results: [] },
      operator_version: "ledger-1", version: "names-1", attribution: [],
    }) });
    const answer = await api.resolveEstablishment(query);
    expect(answer.relation).toEqual({ reason: "no_snapshot" });
    expect(answer.candidates).toEqual([]);
  });

  it("sends a site job with custom column names and unmodified CSV", async () => {
    const f = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ id: "j", status: "running", processed_rows: 0, source: { operator_version: "ledger-1" } }, { status: 202 }),
    );
    const csv = "service_code,establishment_number,as_of,site,location\n110,01A0000001,2026-06-30,○○,○○市\n";
    const job = await companyResolver({ fetch: f }).createJob(csv, { mode: "site", nameColumn: "site", addressColumn: "location" });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe("https://company-resolver.queria.io/v1/jobs?mode=site&name_column=site&address_column=location");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(csv);
    expect(job.processedRows).toBe(0);
    expect(job.source.operatorVersion).toBe("ledger-1");
    expectTypeOf<"owner_basis" | "notice_action" | "effective_on" | "published_on">().toExtend<SiteResultColumn>();
    expectTypeOf<"supporting_service_code" | "operator_reason" | "candidate_legal_entity_number" | "name_candidate_legal_entity_number">().toExtend<SiteResultColumn>();
    expectTypeOf<{ mode: "site"; addressKind: "headquarters" }>().not.toExtend<SiteJobOptions>();
  });
});
