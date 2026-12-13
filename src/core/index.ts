// Shared by every API module: the key, the base URL, snake_case on the wire and camelCase in JavaScript.

export type Options = {
  /** Queria API key. A browser key (`qa_`) is sent as `?key=`; any other key as `Authorization: Bearer` */
  key?: string;
  /** Base URL of the API */
  api?: string;
  fetch?: typeof fetch;
};

export type Value = string | number | boolean | null | undefined | readonly (string | number)[];
export type Query = Record<string, Value>;

/** The API's JSON with its keys in camelCase */
export type Json = { [key: string]: unknown };

/** `source` of a response. Show `attribution` where the results are shown */
export type Source<Attribution = string> = { dataset: string; version: string; attribution: Attribution };

/** `snake_case` as `snakeCase`, the way `toCamel` writes keys */
export type Camel<S extends string> = S extends `${infer A}_${infer B}${infer C}` ? `${A}${Uppercase<B>}${Camel<C>}` : S;

/** [longitude, latitude] */
export type Position = [number, number];
export type MultiPolygon = { type: "MultiPolygon"; coordinates: Position[][][] };
export type Feature<Geometry, Properties> = { type: "Feature"; geometry: Geometry; properties: Properties };

export class QueriaError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const mapKeys =
  (f: (s: string) => string) =>
  (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(mapKeys(f))
      : isObject(v)
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [f(k), mapKeys(f)(x)]))
        : v;

export const toSnake = mapKeys(snake);
export const toCamel = mapKeys(camel);

/** Query parameters in snake_case; an array repeats its name, undefined and null are left out */
export const params = (query: Query): URLSearchParams =>
  new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) =>
      v === undefined || v === null ? [] : Array.isArray(v) ? v.map((x) => [snake(k), String(x)]) : [[snake(k), String(v)]],
    ),
  );

export type Call = {
  get: <T = Json>(path: string, query?: Query, init?: RequestInit) => Promise<T>;
  /** A string body is sent as it is (set its `Content-Type` in `init`); any other body as JSON */
  post: <T = Json>(path: string, body: unknown, query?: Query, init?: RequestInit) => Promise<T>;
  /** The body of a GET that is not JSON, such as CSV */
  text: (path: string, query?: Query, init?: RequestInit) => Promise<string>;
};

/** GET and POST against one API, throwing its errors as `Error` */
export const caller = (defaultApi: string, Error: new (status: number, code: string, message: string) => QueriaError, options: Options = {}): Call => {
  const api = options.api ?? defaultApi;
  const f = options.fetch ?? globalThis.fetch.bind(globalThis);
  const browserKey = options.key?.startsWith("qa_") ? options.key : undefined;
  const serverKey = options.key && !browserKey ? options.key : undefined;
  const request = async (path: string, query: Query, init: RequestInit, raw: boolean): Promise<unknown> => {
    const headers = new Headers(init.headers);
    if (serverKey) headers.set("Authorization", `Bearer ${serverKey}`);
    const search = params({ ...query, key: browserKey }).toString();
    const res = await f(`${api}${path}${search ? `?${search}` : ""}`, { ...init, headers });
    const text = await res.text();
    const body = ((): { error?: { code?: string; message?: string } } | undefined => {
      try {
        return JSON.parse(text);
      } catch {
        return undefined;
      }
    })();
    if (!res.ok || (body === undefined && !raw)) {
      throw new Error(res.status, body?.error?.code ?? "internal", body?.error?.message ?? (res.statusText || "The response is not JSON"));
    }
    return raw ? text : toCamel(body);
  };
  return {
    get: <T>(path: string, query: Query = {}, init: RequestInit = {}) => request(path, query, init, false) as Promise<T>,
    post: <T>(path: string, body: unknown, query: Query = {}, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (typeof body !== "string") headers.set("Content-Type", "application/json");
      return request(path, query, { ...init, method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(toSnake(body)) }, false) as Promise<T>;
    },
    text: (path, query = {}, init = {}) => request(path, query, init, true) as Promise<string>,
  };
};

export const segment = (s: string) => encodeURIComponent(s);
