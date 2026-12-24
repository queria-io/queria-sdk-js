// Place names, stations, shops and facilities in Japan: https://places.queria.io
import { caller, type Options, QueriaError, segment, type Source } from "../core/index.js";

export type { Source };

export type Kind = "prefecture" | "city" | "former_city" | "town" | "station" | "poi";

/** Set `language` explicitly for non-Japanese names. The default and fallback are Japanese. */
export type Language = "ja" | "en" | "zh-Hans" | "zh-Hant" | "ko";

export type Suggestion = {
  placeId: string;
  name: string;
  address: string | null;
  kind: Kind;
  type: string;
  typeLabel: string;
  latitude: number;
  longitude: number;
};

/** Distance from the search center in meters */
export type Near = Suggestion & { distance: number };

/** A Wikimedia Commons photo. Show `author`, `license` and `sourceUrl` near it */
export type Photo = {
  url: string;
  width: number | null;
  height: number | null;
  author: string | null;
  license: string | null;
  licenseUrl: string | null;
  sourceUrl: string | null;
};

/** Fields in an `include` group are absent unless requested and null when unavailable. */
export type Place = Suggestion & {
  country: string;
  sourceType: string;
  sourceId: string;
  reading: string | null;
  localGovernmentCode: string | null;
  phone?: string | null;
  websites?: string[] | null;
  openingHours?: string | null;
  brand?: string | null;
  industryCode?: string | null;
  industryDetailCode?: string | null;
  industryDetailName?: string | null;
  lines?: string[] | null;
  photos?: Photo[] | null;
  wikidataId?: string | null;
};

export type PlaceType = {
  type: string;
  label: string;
  /** `overture` or `queria` */
  definedBy: string;
  listed: boolean;
  unattended: boolean;
  description: string | null;
};

/** [west, south, east, north], as MapLibre's `map.getBounds().toArray().flat()` gives it */
export type Bbox = readonly [number, number, number, number] | readonly number[];

type Filter = { type?: readonly string[]; excludeType?: readonly string[]; includeUnlisted?: boolean; limit?: number; language?: Language };

export type AutocompleteQuery = Filter & { q: string; latitude?: number; longitude?: number };
export type SearchQuery = AutocompleteQuery & { bbox?: Bbox; industry?: string };
export type NearbyQuery = Filter & { latitude?: number; longitude?: number; radius?: number; bbox?: Bbox; industry?: string; cursor?: string };
export type LanguageQuery = { language?: Language };
export type Include = "contact" | "industry" | "lines" | "photos" | "wikidata";
export type PlaceQuery = LanguageQuery & { include?: readonly Include[] };

export type SuggestionsResponse = { results: Suggestion[]; source: Source };
export type NearbyResponse = { results: Near[]; nextCursor: string | null; source: Source };
export type PlaceResponse = { place: Place; source: Source };
export type BatchResponse = { results: (PlaceResponse | { error: { code: string; message: string } })[]; source: Source };

export class PlacesError extends QueriaError {}

const BATCH_MAX = 100;

const chunks = <T>(xs: readonly T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));

const withBbox = <Q extends { bbox?: Bbox }>(q: Q) => ({ ...q, bbox: q.bbox?.join(",") });
const details = ({ language, include }: PlaceQuery) => ({ language, include: include?.length ? include.join(",") : undefined });

export const places = (options: Options = {}) => {
  const call = caller("https://places.queria.io", PlacesError, options);
  const nearby = (q: NearbyQuery, init?: RequestInit) => call.get<NearbyResponse>("/v1/nearby", withBbox(q), init);
  return {
    /** Suggestions from partial input, for a search box */
    autocomplete: (q: AutocompleteQuery, init?: RequestInit) => call.get<SuggestionsResponse>("/v1/autocomplete", q, init),
    /** Places whose name or address has the words */
    search: (q: SearchQuery, init?: RequestInit) => call.get<SuggestionsResponse>("/v1/search", withBbox(q), init),
    /** Places around a point, or inside the map view, nearest first */
    nearby,
    /** A place's details by its ID */
    place: (placeId: string, query: PlaceQuery = {}, init?: RequestInit) =>
      call.get<PlaceResponse>(`/v1/places/${segment(placeId)}`, details(query), init),
    /** Places by their IDs, in the same order, 100 per call */
    batch: async (placeIds: readonly string[], query: PlaceQuery = {}, init?: RequestInit): Promise<BatchResponse> => {
      const params = details(query);
      const answers = await chunks(placeIds, BATCH_MAX).reduce<Promise<BatchResponse[]>>(
        async (done, ids) => [...(await done), await call.post<BatchResponse>("/v1/places/batch", { placeIds: ids }, params, init)],
        Promise.resolve([]),
      );
      const last = answers.at(-1);
      const attribution = [...new Set(answers.flatMap((a) => a.source?.attribution?.split(" / ") ?? []))].join(" / ");
      return {
        results: answers.flatMap((a) => a.results),
        source: last ? { ...last.source, attribution } : { dataset: "", version: "", attribution },
      };
    },
    /** The place types that `type` and `excludeType` take */
    types: (init?: RequestInit) => call.get<{ types: PlaceType[] }>("/v1/types", {}, init),
    /** Every page of nearby */
    nearbyPages: async function* (q: NearbyQuery, init?: RequestInit) {
      let cursor = q.cursor;
      do {
        const page = await nearby({ ...q, cursor }, init);
        yield page;
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
    },
  };
};
