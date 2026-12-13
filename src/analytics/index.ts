// Statistics of an area, computed on request: https://analytics.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class AnalyticsError extends QueriaError {}

export const analytics = (options: Options = {}) => {
  const call = caller("https://analytics.queria.io", AnalyticsError, options);
  return {
    /** Population, households and facilities in an area */
    stats: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/stats", query, init),
    /** People per shop for each 250 m mesh if one more shop opens */
    saturation: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/saturation", query, init),
    /** Meshes that meet a condition */
    threshold: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/threshold", query, init),
    /** The industries that saturation and stats take */
    industries: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/industries", query, init),
  };
};
