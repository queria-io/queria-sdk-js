// Company names and addresses to legal entity numbers, and back: https://company-resolver.queria.io
import { caller, type Options, QueriaError, segment, type Source as CoreSource } from "../core/index.js";

/** `version` is null when the index has none. `reverseVersion` is the version of the data that the reverse lookup read, when there was one */
export type Source = Omit<CoreSource, "version"> & { version: string | null; reverseVersion?: string };

type Match = "exact" | "mismatch" | "missing";

export type Candidate = {
  legalEntityNumber: string;
  name: string;
  /** The former name that matched */
  formerName?: string;
  prefecture: string | null;
  city: string | null;
  localGovernmentCode: string | null;
  /** A closed company is a candidate only when its name is the same as the input, and never makes the answer `matched` */
  status: "active" | "closed";
  closeDate: string | null;
  /** For a company dissolved by a merger, the company that took over */
  successorLegalEntityNumber: string | null;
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
  results: Candidate[];
};

export type ForwardQuery = { name: string; address?: string; limit?: number };
export type ForwardResponse = Answer & { source: Source };
export type ForwardBatchResponse = { results: ForwardResponse[]; source: Source };

export type EstablishmentQuery = {
  /** Two digits for disability welfare or three for long-term care */
  serviceCode: string;
  /** Ten characters, including any leading zeroes or letters */
  establishmentNumber: string;
  /** YYYY-MM-DD. Applies to the operator ledger only. */
  asOf: string;
  name: string;
  address: string;
};

type Observation = {
  observedOn: string;
  /** When to check the ledger again. This is not the operator's end date. */
  nextCheckOn: string;
};

type OperatorEvidence = Observation & {
  legalEntityNumber: string;
  corporateName: string | null;
  sourceUrl: string;
  sourceSha256: string;
};

export type OperatorRelation =
  | { reason: "no_snapshot" }
  | (Observation & { reason: "stale" | "missing_site" | "invalid_number" | "unresolved_rows" | "identity_conflict" })
  | {
      reason: "notice_review";
      noticeAction: "designated" | "closed" | "suspended" | "resumed" | "conflict";
      effectiveOn: string;
      publishedOn: string;
      sourceUrl: string;
      sourceSha256: string;
    }
  | (OperatorEvidence & {
      reason: "municipal";
      publishedOn?: string;
      precision?: "day" | "month";
      ownerBasis?: "unique_name" | "same_city" | "reported_number";
    })
  | (OperatorEvidence & { reason: "related_service"; supportingServiceCode: string })
  | (OperatorEvidence & {
      reason: "observed" | "prior";
      /** Consecutive publication dates with the same operator, newest first */
      observedDates: string[];
    });

export type EstablishmentResponse = {
  status: "candidates" | "not_found";
  /** Up to five possible operator numbers, for review only */
  candidates: string[];
  relation: OperatorRelation;
  /** The operator in the ledger differs from a matched name result */
  conflict: boolean;
  nameSearch: Answer;
  operatorVersion: string;
  version: string | null;
  attribution: string[];
};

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
  /** `restart_required`: the data changed too often while the job ran, and the CSV has to be sent again as a new job */
  status: "running" | "done" | "restart_required";
  rows: number;
  /** Goes back to 0 when the data changes and the job starts over */
  processedRows: number;
  createdAt: string;
  expiresAt: string;
  source: Source & { operatorVersion?: string };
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
  | "invoice_status"
  | "legal_entity_status"
  | "close_date"
  | "successor_legal_entity_number";

/** The CSV must include service_code, establishment_number and as_of, plus a name and address. */
export type SiteJobOptions = Omit<JobOptions, "addressKind"> & { mode: "site"; addressKind?: never };

/** Extra CSV columns in site mode. The numbers are for review only. */
export type SiteResultColumn =
  | "status"
  | "candidate_legal_entity_number"
  | "operator_reason"
  | "observed_on"
  | "next_check_on"
  | "name_candidate_legal_entity_number"
  | "conflict"
  | "operator_version"
  | "source_url"
  | "source_sha256"
  | "supporting_service_code"
  | "owner_basis"
  | "notice_action"
  | "effective_on"
  | "published_on";

export class CompanyResolverError extends QueriaError {}

export const companyResolver = (options: Options = {}) => {
  const call = caller("https://company-resolver.queria.io", CompanyResolverError, options);
  return {
    /** Companies whose name starts with the input */
    autocomplete: (q: { name: string; limit?: number }, init?: RequestInit) =>
      call.get<{ results: Suggestion[]; source: Source }>("/v1/autocomplete", q, init),
    /** A name and address to candidate legal entity numbers */
    forward: (q: ForwardQuery, init?: RequestInit) => call.get<ForwardResponse>("/v1/forward", q, init),
    /** Up to 20 names in one call */
    forwardBatch: (body: { queries: readonly ForwardQuery[] }, init?: RequestInit) =>
      call.post<ForwardBatchResponse>("/v1/forward/batch", body, {}, init),
    /** Look up possible operators of a welfare or care establishment */
    resolveEstablishment: (q: EstablishmentQuery, init?: RequestInit) =>
      call.get<EstablishmentResponse>("/v1/establishments/resolve", q, init),
    /** A legal entity number to the company's name, address and invoice registration */
    reverse: (q: { legalEntityNumber: string }, init?: RequestInit) => call.get<Company>("/v1/reverse", q, init),
    /** A securities code (Japan) or a ticker (US) to its company */
    security: (code: string, q: { country?: "JP" | "US" } = {}, init?: RequestInit) =>
      call.get<SecurityResponse>(`/v1/securities/${segment(code)}`, q, init),
    /** Starts matching a CSV of up to 100,000 rows and 50 MB; a Pro key only */
    createJob: (csv: string, q: (JobOptions & { mode?: never }) | SiteJobOptions = {}, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("Content-Type", "text/csv");
      return call.post<Job>("/v1/jobs", csv, q, { ...init, headers });
    },
    /** How far a job has got */
    job: (id: string, init?: RequestInit) => call.get<Job>(`/v1/jobs/${segment(id)}`, {}, init),
    /** The CSV of a finished job: the input with `ResultColumn`s or `SiteResultColumn`s added. Throws `job_running` until it is done and `job_restart_required` when the CSV has to be sent again */
    jobResult: (id: string, init?: RequestInit) => call.text(`/v1/jobs/${segment(id)}/result`, {}, init),
  };
};
