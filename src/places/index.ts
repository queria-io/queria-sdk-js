// Client for Queria Places (https://places.queria.io): place names, stations, shops and facilities in Japan.
// Each function calls one endpoint and returns its JSON as is. This module imports nothing.

export type PlacesOptions = {
  /** Queria API key (`qa_`). Register the page's origin on the key at https://queria.io/settings/developer-keys */
  key?: string;
  /** Base URL of the API */
  api?: string;
  fetch?: typeof fetch;
};

export type Kind = "prefecture" | "city" | "former_city" | "town" | "station" | "poi";

export type Suggestion = {
  /**
   * UUID. Places has no addresses down to block and lot numbers: for those, call the geocoder's
   * autocomplete next to this one and append its results
   */
  place_id: string;
  name: string;
  address: string | null;
  kind: Kind;
  type: string;
  type_label: string;
  lat: number;
  lng: number;
};

export type Near = Suggestion & { distance_m: number };

export type Place = Suggestion & {
  country: string;
  source_type: string;
  source_id: string;
  reading: string | null;
  lg_code: string | null;
  lines: string[] | null;
  phone: string | null;
  websites: string[] | null;
  brand: string | null;
  industry_code: string | null;
  industry_detail_code: string | null;
  industry_detail_name: string | null;
};

export type Source = { dataset: string; version: string; attribution: string[] };

/**
 * [west, south, east, north], as a GeoJSON bbox and MapLibre's `map.getBounds().toArray().flat()` (typed number[]).
 * The API takes up to 1,000 m from its center to a corner (5,000 m when only listed types are asked for)
 */
export type Bbox = readonly [number, number, number, number] | readonly number[];

type Filter = {
  /** Only these types (see /v1/types) */
  type?: readonly string[];
  /** Leave these types out */
  excludeType?: readonly string[];
  limit?: number;
};

export type AutocompleteQuery = Filter & { q: string; lat?: number; lng?: number };
export type SearchQuery = AutocompleteQuery & { bbox?: Bbox; industry?: string };
export type NearbyQuery = Filter & {
  lat?: number;
  lng?: number;
  /** Meters, 500 by default */
  radius?: number;
  /** Instead of lat, lng and radius */
  bbox?: Bbox;
  /** Japan Standard Industrial Classification, 2 to 4 digits */
  industry?: string;
  /** next_page_token of the response before */
  pageToken?: string;
};

/** The API's error, with its code (invalid_request, invalid_key, rate_limited, ...) and HTTP status */
export class PlacesError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PlacesError";
  }
}

const DEFAULT_API = "https://places.queria.io";
/** IDs per call of /v1/places/batch */
const BATCH_MAX = 100;

type Value = string | number | readonly (string | number)[] | undefined;

/** Query parameters; an array repeats its name, undefined is left out */
export const params = (values: Record<string, Value>): URLSearchParams =>
  new URLSearchParams(
    Object.entries(values).flatMap(([k, v]) =>
      v === undefined ? [] : Array.isArray(v) ? v.map((x) => [k, String(x)]) : [[k, String(v)]],
    ),
  );

const filter = (q: Filter) => ({ type: q.type, exclude_type: q.excludeType, limit: q.limit });

/** The functions that call each endpoint, with the key and base URL set once */
export const places = (options: PlacesOptions = {}) => {
  const api = options.api ?? DEFAULT_API;
  const f = options.fetch ?? globalThis.fetch.bind(globalThis);
  const call = async <T>(path: string, query: Record<string, Value>, init?: RequestInit): Promise<T> => {
    const res = await f(`${api}${path}?${params({ ...query, key: options.key || undefined })}`, init);
    const body = (await res.json().catch(() => undefined)) as (T & { error?: { code: string; message: string } }) | undefined;
    if (!res.ok || body === undefined) {
      throw new PlacesError(res.status, body?.error?.code ?? "internal", body?.error?.message ?? (res.statusText || "The response is not JSON"));
    }
    return body;
  };
  const endpoints = {
    /** Suggestions from partial input, for a search box. Call it as the user types */
    autocomplete: (q: AutocompleteQuery, init?: RequestInit) =>
      call<{ places: Suggestion[]; source: Source }>("/v1/autocomplete", { q: q.q, lat: q.lat, lng: q.lng, ...filter(q) }, init),
    /** Places whose name or address has the words, nearest to lat and lng, or inside bbox */
    search: (q: SearchQuery, init?: RequestInit) =>
      call<{ places: Suggestion[]; source: Source }>(
        "/v1/search",
        { q: q.q, lat: q.lat, lng: q.lng, bbox: q.bbox?.join(","), industry: q.industry, ...filter(q) },
        init,
      ),
    /** Places around a point, or inside the map view, nearest first */
    nearby: (q: NearbyQuery, init?: RequestInit) =>
      call<{ places: Near[]; next_page_token: string | null; source: Source }>(
        "/v1/nearby",
        { lat: q.lat, lng: q.lng, radius: q.radius, bbox: q.bbox?.join(","), industry: q.industry, page_token: q.pageToken, ...filter(q) },
        init,
      ),
    /** A place's details by its ID */
    place: (placeId: string, init?: RequestInit) =>
      call<{ place: Place; source: Source }>(`/v1/places/${encodeURIComponent(placeId)}`, {}, init),
  };
  const jsonHeaders = (headers?: HeadersInit) => {
    const h = new Headers(headers);
    h.set("Content-Type", "application/json");
    return h;
  };
  type Batch = { results: ({ place: Place } | { error: { code: string; message: string } })[]; source: Source };
  const batchOf = (ids: readonly string[], init?: RequestInit) =>
    call<Batch>(
      "/v1/places/batch",
      {},
      { ...init, method: "POST", headers: jsonHeaders(init?.headers), body: JSON.stringify({ place_ids: ids }) },
    );
  return {
    ...endpoints,
    /**
     * Places' details by their IDs, in the same order; an ID not found gives an error in its place.
     * More than 100 IDs are asked for 100 at a time, one call after another
     */
    batch: async (placeIds: readonly string[], init?: RequestInit): Promise<Batch> => {
      const chunks = Array.from({ length: Math.ceil(placeIds.length / BATCH_MAX) }, (_, i) =>
        placeIds.slice(i * BATCH_MAX, (i + 1) * BATCH_MAX),
      );
      const answers = await chunks.reduce<Promise<Batch[]>>(
        async (done, ids) => [...(await done), await batchOf(ids, init)],
        Promise.resolve([]),
      );
      const last = answers.at(-1);
      // Each call's attribution names only the sources of its own places: show all of them
      const attribution = [...new Set(answers.flatMap((a) => a.source?.attribution ?? []))];
      return {
        results: answers.flatMap((a) => a.results),
        source: last ? { ...last.source, attribution } : { dataset: "", version: "", attribution: [] },
      };
    },
    /** Every page of nearby, one page at a time, following next_page_token */
    nearbyPages: async function* (q: NearbyQuery, init?: RequestInit) {
      let token = q.pageToken;
      do {
        const page = await endpoints.nearby({ ...q, pageToken: token }, init);
        yield page;
        token = page.next_page_token ?? undefined;
      } while (token !== undefined);
    },
  };
};
