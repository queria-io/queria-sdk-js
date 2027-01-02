// Japanese addresses to coordinates and codes, and back: https://geocoder.queria.io
import { caller, type Options, QueriaError, segment, type Source } from "../core/index.js";

export type { Source };

export type Level =
  | "prefecture"
  | "city"
  | "larger_section_town"
  | "chome"
  | "small_administrative_unit"
  | "block_number"
  | "residence_number"
  | "land_number";

export type System = "street_address" | "postal_code" | "small_area" | "city" | "mesh_1km";

/** The groups of fields `forward` adds to its results */
export type Include = "match" | "structured_address" | "ids" | "codes" | "small_area" | "evidence";

type Nullable<Keys extends string> = { [K in Keys]: string | null };

export type StructuredAddress = Nullable<
  | "prefecture"
  | "county"
  | "city"
  | "ward"
  | "kyotoStreet"
  | "streetAddress"
  | "largerSectionTown"
  | "chome"
  | "smallAdministrativeUnit"
  | "streetAddressQualifier"
  | "cityBlock"
  | "blockNumber"
  | "residenceNumber"
  | "landNumber"
>;

export type Ids = {
  localGovernmentCode: string | null;
  streetAddressId: string | null;
  /** `localGovernmentCode` and `streetAddressId` joined: 13 digits, what `code("street_address", …)` takes */
  streetAddressCode: string | null;
  displayedAddressFlag: boolean | null;
} & Nullable<"blockId" | "residenceId" | "residenceBranchId" | "landId">;

export type ForwardCodes = Nullable<"prefectureCode" | "cityCode" | "postalCode" | "mesh1km" | "mesh500m" | "mesh250m">;

export type Step =
  | "former_city"
  | "renamed_ward"
  | "city_inferred"
  | "kyoto_street_skipped"
  | "name_skipped"
  | "partway"
  | "text_skipped"
  | "prefix_dropped"
  | "prefix_added";

export type Evidence = {
  /** Where the coordinates come from. Null when it is not a point of a dataset */
  point: {
    dataset: "address_br" | "nlftp" | "estimated_parcels" | "municipal_chiban" | "municipal_chibanzu" | "municipal_residential_address" | null;
    pointType:
      | "residence_number"
      | "block_number"
      | "land_number"
      | "parent_land_number"
      | "history"
      | "street_address"
      | "street_address_derived"
      | "city"
      | "prefecture";
    rank: number | null;
    keys: Nullable<"localGovernmentCode" | "streetAddressId" | "blockId" | "residenceId" | "residenceBranchId" | "landId" | "number">;
  } | null;
  matched: Nullable<"area" | "number" | "skipped">;
  steps: Step[];
};

export type GeocodeResult = {
  fullAddress: string;
  unmatchedAddress: string[] | null;
  latitude: number | null;
  longitude: number | null;
  matchLevel: Level;
  coordinatesLevel: Level | "parent_land_number" | null;
  coordinatesEstimated: boolean;
  localGovernmentCode: string | null;
  ambiguous: boolean;
  /** Number of matches, including those beyond the requested limit */
  "candidates": number;
  /** With `include: ["match"]` */
  score?: number;
  structuredAddress?: StructuredAddress;
  ids?: Ids;
  codes?: ForwardCodes;
  smallAreaCode?: string | null;
  evidence?: Evidence;
};

/** One address and its candidates, best first. Empty when the address does not match */
export type ForwardItem = { address: string; results: GeocodeResult[] };
export type ForwardResponse = ForwardItem & { source: Source };
export type ForwardBatchResponse = { results: ForwardItem[]; source: Source };

type Area = {
  prefectureCode?: string;
  /** A 5-digit city code or a 6-digit code with its check digit. Takes precedence over prefectureCode */
  localGovernmentCode?: string;
};
/** `en` returns `fullAddress` in romaji, or in Japanese when a part has no romaji. Other fields do not change. The default is `ja` */
export type Language = "ja" | "en";

type ForwardOptions = Area & { limit?: number; language?: Language; include?: readonly Include[] };

export type ForwardQuery = ForwardOptions & { address: string };
/** Up to 25 addresses */
export type ForwardBatchBody = ForwardOptions & { addresses: readonly string[] };

export type ReverseQuery = { latitude: number; longitude: number; language?: Language; include?: readonly ("address" | "codes" | "parcel")[] };

export type ReverseResult = {
  latitude: number;
  longitude: number;
  localGovernmentCode: string | null;
  smallAreaCode: string | null;
  /** The area the point is in, or null when it is in none */
  matchLevel: "prefecture" | "city" | "small_area" | null;
  /** With `include: ["address"]`: the nearest address point; null when the point is in no city */
  address?: {
    fullAddress: string;
    matchLevel: Level | null;
    latitude: number;
    longitude: number;
    /** Distance in meters from the query point */
    distance: number;
    streetAddressId: string;
  } | null;
  codes?: { prefectureCode: string | null; cityCode: string | null; mesh1km: string; mesh500m: string; mesh250m: string };
  /** With `include: ["parcel"]`: the land parcel that holds the point, where a parcel map exists */
  parcel?: {
    landNumber: string;
    largerSectionTown: string | null;
    chome: string | null;
    smallAdministrativeUnit: string | null;
    registryMap: { file: string; fudeId: string; url: string | null };
    municipalMap: { url: string | null };
  } | null;
  /** `dataset` is null when only the boundary tiles were read */
  source: Omit<Source, "dataset"> & { dataset: string | null };
};

export type PostalAddress = {
  postalCode: string;
  localGovernmentCode: string;
  prefecture: string;
  city: string;
  kind: "area" | "office" | "po_box";
  town: string | null;
  townRaw: string | null;
  prefectureKana: string | null;
  cityKana: string | null;
  townKana: string | null;
  building: string | null;
  floor: string | null;
  officeName: string | null;
  officeNameKana: string | null;
  addressDetail: string | null;
};
export type PostalResponse = { results: PostalAddress[]; source: Source };

export type AutocompleteQuery = { address: string; session?: string; limit?: number; maxLevel?: "prefecture" | "city" | "street_address" };

export type Suggestion = {
  address: string;
  level: "prefecture" | "city" | "street_address" | "block_number" | "land_number";
  prefectureCode: string;
  localGovernmentCode: string | null;
  streetAddressId: string | null;
  streetAddressCode: string | null;
  number: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
};
export type AutocompleteResponse = { address: string; results: Suggestion[]; source: Source };

export type RelatedCode = { code: string; name: string | null; latitude: number | null; longitude: number | null; share: number | null };
export type NamedCity = { localGovernmentCode: string; name: string };

export type CodeResponse = {
  system: System;
  code: string;
  name: string | null;
  latitude: number | null;
  longitude: number | null;
  prefectureCode: string | null;
  cityCode: string | null;
  localGovernmentCode: string | null;
  /** Codes of the other systems whose areas overlap, the largest share first */
  related: { streetAddress: RelatedCode[]; postalCode: RelatedCode[]; smallArea: RelatedCode[]; mesh1km: RelatedCode[] };
  /** For a city code: when the code was in use and which city took over its area; otherwise null */
  history: {
    validFrom: string | null;
    validTo: string | null;
    current: NamedCity | null;
    former: (NamedCity & { validTo: string | null })[];
  } | null;
  source: Source;
};

/** Values to add up by city, by the city codes of any year since 1970-04 (1 to 10,000 rows). The names in `values` are returned as given */
export type RegroupBody = { rows: readonly { code: string; values: Readonly<Record<string, number | null>> }[] };
export type RegroupResponse = {
  /** The totals for the current cities, in code order */
  rows: (NamedCity & { values: Record<string, number | null>; from: string[] })[];
  /** Rows that were added to no city: `unknown` is not in the data, `split` went to several cities */
  unallocated: { code: string; reason: "unknown" | "split" }[];
  source: Source;
};

export class GeocoderError extends QueriaError {}

const joined = <Q extends { include?: readonly string[] }>(q: Q) => ({ ...q, include: q.include?.join(",") });

export const geocoder = (options: Options = {}) => {
  const call = caller("https://geocoder.queria.io", GeocoderError, options);
  return {
    /** An address to its place and codes */
    forward: (q: ForwardQuery, init?: RequestInit) => call.get<ForwardResponse>("/v1/forward", joined(q), init),
    /** Many addresses in one call */
    forwardBatch: (body: ForwardBatchBody, init?: RequestInit) => call.post<ForwardBatchResponse>("/v1/forward/batch", joined(body), {}, init),
    /** Suggestions as an address is typed */
    autocomplete: (q: AutocompleteQuery, init?: RequestInit) => call.get<AutocompleteResponse>("/v1/autocomplete", q, init),
    /** A point to its address and codes */
    reverse: (q: ReverseQuery, init?: RequestInit) => call.get<ReverseResult>("/v1/reverse", joined(q), init),
    /** All delivery areas and offices for a postal code, including leading zeros. */
    postalAddresses: (code: string, init?: RequestInit) =>
      call.get<PostalResponse>(`/v1/postal-codes/${segment(code)}`, {}, init),
    /** A code of a system (city, town, ...) and what it names */
    code: (system: System, code: string, init?: RequestInit) => call.get<CodeResponse>(`/v1/codes/${segment(system)}/${segment(code)}`, {}, init),
    /** Values by city code as totals by current city, for statistics from before mergers */
    regroup: (body: RegroupBody, init?: RequestInit) => call.post<RegroupResponse>("/v1/codes/city/current", body, {}, init, "values"),
  };
};
