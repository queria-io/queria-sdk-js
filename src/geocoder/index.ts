// Japanese addresses to coordinates and codes, and back: https://geocoder.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class GeocoderError extends QueriaError {}

export const geocoder = (options: Options = {}) => {
  const call = caller("https://geocoder.queria.io", GeocoderError, options);
  return {
    /** An address to its place and codes */
    forward: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/forward", query, init),
    /** Many addresses in one call */
    forwardBatch: <T = Json>(body: unknown, init?: RequestInit) => call.post<T>("/v1/forward/batch", body, {}, init),
    /** Suggestions as an address is typed */
    autocomplete: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/autocomplete", query, init),
    /** A point to its address and codes */
    reverse: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/reverse", query, init),
    /** A code of a system (city, town, ...) and what it names */
    code: <T = Json>(system: string, code: string, query: Query = {}, init?: RequestInit) => call.get<T>(`/v1/codes/${segment(system)}/${segment(code)}`, query, init),
  };
};
