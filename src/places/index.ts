// Place names, stations, shops and facilities in Japan: https://places.queria.io
import { caller, type Options, QueriaError, segment } from "../core/index.js";

export type Kind = "prefecture" | "city" | "former_city" | "town" | "station" | "poi";

export type Suggestion = {
  placeId: string;
  name: string;
  address: string | null;
  kind: Kind;
  type: string;
  typeLabel: string;
  lat: number;
  lng: number;
};

export type Near = Suggestion & { distanceM: number };

export type Place = Suggestion & {
  country: string;
  sourceType: string;
  sourceId: string;
  reading: string | null;
  lgCode: string | null;
  lines: string[] | null;
  phone: string | null;
  websites: string[] | null;
  brand: string | null;
  industryCode: string | null;
  industryDetailCode: string | null;
  industryDetailName: string | null;
};

export type Source = { dataset: string; version: string; attribution: string[] };

/** [west, south, east, north], as MapLibre's `map.getBounds().toArray().flat()` gives it */
export type Bbox = readonly [number, number, number, number] | readonly number[];

type Filter = { type?: readonly string[]; excludeType?: readonly string[]; limit?: number };

export type AutocompleteQuery = Filter & { q: string; lat?: number; lng?: number };
export type SearchQuery = AutocompleteQuery & { bbox?: Bbox; industry?: string };
export type NearbyQuery = Filter & { lat?: number; lng?: number; radius?: number; bbox?: Bbox; industry?: string; pageToken?: string };

type Batch = { results: ({ place: Place } | { error: { code: string; message: string } })[]; source: Source };

export class PlacesError extends QueriaError {}

const BATCH_MAX = 100;

const chunks = <T>(xs: readonly T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));

const withBbox = <Q extends { bbox?: Bbox }>(q: Q) => ({ ...q, bbox: q.bbox?.join(",") });

export const places = (options: Options = {}) => {
  const call = caller("https://places.queria.io", PlacesError, options);
  const nearby = (q: NearbyQuery, init?: RequestInit) =>
    call.get<{ places: Near[]; nextPageToken: string | null; source: Source }>("/v1/nearby", withBbox(q), init);
  return {
    /** Suggestions from partial input, for a search box */
    autocomplete: (q: AutocompleteQuery, init?: RequestInit) =>
      call.get<{ places: Suggestion[]; source: Source }>("/v1/autocomplete", q, init),
    /** Places whose name or address has the words */
    search: (q: SearchQuery, init?: RequestInit) =>
      call.get<{ places: Suggestion[]; source: Source }>("/v1/search", withBbox(q), init),
    /** Places around a point, or inside the map view, nearest first */
    nearby,
    /** A place's details by its ID */
    place: (placeId: string, init?: RequestInit) =>
      call.get<{ place: Place; source: Source }>(`/v1/places/${segment(placeId)}`, {}, init),
    /** Places by their IDs, in the same order, 100 per call */
    batch: async (placeIds: readonly string[], init?: RequestInit): Promise<Batch> => {
      const answers = await chunks(placeIds, BATCH_MAX).reduce<Promise<Batch[]>>(
        async (done, ids) => [...(await done), await call.post<Batch>("/v1/places/batch", { placeIds: ids }, {}, init)],
        Promise.resolve([]),
      );
      const last = answers.at(-1);
      const attribution = [...new Set(answers.flatMap((a) => a.source?.attribution ?? []))];
      return {
        results: answers.flatMap((a) => a.results),
        source: last ? { ...last.source, attribution } : { dataset: "", version: "", attribution: [] },
      };
    },
    /** Every page of nearby */
    nearbyPages: async function* (q: NearbyQuery, init?: RequestInit) {
      let token = q.pageToken;
      do {
        const page = await nearby({ ...q, pageToken: token }, init);
        yield page;
        token = page.nextPageToken ?? undefined;
      } while (token !== undefined);
    },
  };
};
