// Company names and addresses to legal entity numbers, and back: https://company-resolver.queria.io
import { caller, type Options, QueriaError, segment, type Source as CoreSource } from "../core/index.js";

/** `version` is null when the index has none */
export type Source = Omit<CoreSource, "version"> & { version: string | null };

type Match = "exact" | "mismatch" | "missing";

export type Candidate = {
  legalEntityNumber: string;
  name: string;
  /** The former name that matched */
  formerName?: string;
  prefecture: string | null;
  city: string | null;
  localGovernmentCode: string;
  evidence: {
    /** `exact`, `former` (a former name), `edit(n)` (edit distance n), ... */
    name: string;
    legalForm: Match;
    city: Match;
    /** `missing` when the city does not match or either town is unknown */
    town: Match;
  };
};

export type Answer = {
  status: "matched" | "ambiguous" | "candidates" | "not_found";
  /** Companies with the same name and legal form, or null when they were not counted */
  sameNameCount: number | null;
  candidates: Candidate[];
};

export type ForwardQuery = { name: string; address?: string; limit?: number };
export type ForwardResponse = Answer & { source: Source };
export type ForwardBatchResponse = { results: (Answer & { input: { name: string; address: string | null } })[]; source: Source };

export type Suggestion = {
  legalEntityNumber: string;
  name: string;
  /** Null for a candidate filled in by `forward` */
  furigana: string | null;
  prefecture: string | null;
  city: string | null;
  /** Null for a candidate filled in by `forward` */
  streetNumber: string | null;
  localGovernmentCode: string | null;
  formerName?: string;
  /** `{ name | furigana: "exact" | "prefix" }` for a prefix match; `forward`'s `evidence.name` for a candidate filled in by `forward` */
  evidence: { name: string } | { furigana: "exact" | "prefix" };
};

export type Invoice = {
  /** `T` and the legal entity number */
  registrationNumber: string;
  status: "registered" | "scheduled" | "expired" | "revoked";
  registrationDate: string | null;
  expireDate: string | null;
  disposalDate: string | null;
  asOf: string | null;
};

export type Company = {
  legalEntityNumber: string;
  status: "active" | "closed";
  name: string;
  furigana: string | null;
  /** The National Tax Agency's code of the kind of legal entity (301 is a stock company) */
  kind: string;
  postalCode: string | null;
  prefecture: string | null;
  city: string | null;
  streetNumber: string | null;
  localGovernmentCode: string | null;
  assignmentDate: string | null;
  closeDate: string | null;
  /** The code of the cause of closing */
  closeCause: string | null;
  /** For a company dissolved by a merger, the company that took over */
  successorLegalEntityNumber: string | null;
  /** Oldest first */
  formerNames: { name: string; until: string | null }[];
  /** Oldest first */
  formerAddresses: { prefecture: string | null; city: string | null; streetNumber: string | null; localGovernmentCode: string | null; until: string | null }[];
  /** Null when the company has never been registered */
  invoice: Invoice | null;
  source: Source;
};

export type Security = { id: string; name: string; exchange: string | null };
export type SecurityResponse = { code: string; country: "JP" | "US"; companies: Security[]; source: Source };

export type Job = {
  id: string;
  status: "running" | "done";
  rows: number;
  processedRows: number;
  createdAt: string;
  expiresAt: string;
  source: Source;
};

export type JobOptions = { nameColumn?: string; addressColumn?: string; encoding?: "utf-8" | "shift_jis" };

/** The columns that `jobResult` adds after the columns of the input */
export type ResultColumn =
  | "legal_entity_number"
  | "status"
  | "same_name_count"
  | "resolved_name"
  | "postal_code"
  | "prefecture"
  | "city"
  | "street_number"
  | "local_government_code"
  | "name_evidence"
  | "invoice_registration_number"
  | "invoice_status";

export class CompanyResolverError extends QueriaError {}

export const companyResolver = (options: Options = {}) => {
  const call = caller("https://company-resolver.queria.io", CompanyResolverError, options);
  return {
    /** Companies whose name starts with the input */
    autocomplete: (q: { name: string; limit?: number }, init?: RequestInit) =>
      call.get<{ candidates: Suggestion[]; source: Source }>("/v1/autocomplete", q, init),
    /** A name and address to candidate legal entity numbers */
    forward: (q: ForwardQuery, init?: RequestInit) => call.get<ForwardResponse>("/v1/forward", q, init),
    /** Up to 20 names in one call */
    forwardBatch: (body: { queries: readonly ForwardQuery[] }, init?: RequestInit) =>
      call.post<ForwardBatchResponse>("/v1/forward/batch", body, {}, init),
    /** A legal entity number to the company's name, address and invoice registration */
    reverse: (q: { legalEntityNumber: string }, init?: RequestInit) => call.get<Company>("/v1/reverse", q, init),
    /** A securities code (Japan) or a ticker (US) to its company */
    security: (code: string, q: { country?: "JP" | "US" } = {}, init?: RequestInit) =>
      call.get<SecurityResponse>(`/v1/securities/${segment(code)}`, q, init),
    /** Starts matching a CSV of up to 100,000 rows and 50 MB; a Pro key only */
    createJob: (csv: string, q: JobOptions = {}, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("Content-Type", "text/csv");
      return call.post<Job>("/v1/jobs", csv, q, { ...init, headers });
    },
    /** How far a job has got */
    job: (id: string, init?: RequestInit) => call.get<Job>(`/v1/jobs/${segment(id)}`, {}, init),
    /** The CSV of a finished job: the input with `ResultColumn`s added. Throws `job_running` until it is done */
    jobResult: (id: string, init?: RequestInit) => call.text(`/v1/jobs/${segment(id)}/result`, {}, init),
  };
};
