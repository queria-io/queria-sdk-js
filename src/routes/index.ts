// Routes, travel time matrices and isochrones: https://routes.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class RoutesError extends QueriaError {}

export const routes = (options: Options = {}) => {
  const call = caller("https://routes.queria.io", RoutesError, options);
  return {
    /** The area reachable from a point within a time */
    isochrone: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/isochrone", query, init),
    /** A route through two or more points */
    route: <T = Json>(body: unknown, init?: RequestInit) => call.post<T>("/v1/route", body, {}, init),
    /** Travel times between origins and destinations */
    matrix: <T = Json>(body: unknown, init?: RequestInit) => call.post<T>("/v1/matrix", body, {}, init),
  };
};
