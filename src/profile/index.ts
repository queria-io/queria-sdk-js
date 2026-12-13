// What is known about a point or an area: https://profile.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class ProfileError extends QueriaError {}

export const profile = (options: Options = {}) => {
  const call = caller("https://profile.queria.io", ProfileError, options);
  return {
    /** Zoning, hazards, land price and the area of a point */
    points: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/points", query, init),
    /** Statistics of an area by its code */
    area: <T = Json>(code: string, query: Query = {}, init?: RequestInit) => call.get<T>(`/v1/areas/${segment(code)}`, query, init),
  };
};
