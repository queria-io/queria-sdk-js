# @queria-io/client

Call [Queria](https://queria.io/)'s APIs from JavaScript in the browser and in Node. To query and chart Queria's datasets, use [@queria-io/viz](https://github.com/queria-io/viz) instead.

This package is in 0.x. Breaking changes can happen in any release until 1.0.

## APIs

Each API has its own entry point. Each function calls one endpoint: it takes the API's parameters in camelCase, sends them in snake_case, and returns the JSON with its keys in camelCase. Queries and responses are typed from each API's specification; the types are exported from the entry point.

| Entry point | API | Selected functions |
| --- | --- | --- |
| `@queria-io/client/places` | [places.queria.io](https://queria.io/developers/places) | `autocomplete` `search` `nearby` `place` `batch` `types` `nearbyPages` |
| `@queria-io/client/geocoder` | [geocoder.queria.io](https://queria.io/developers/geocoder) | `forward` `forwardBatch` `autocomplete` `reverse` `code` `regroup` |
| `@queria-io/client/company-resolver` | [company-resolver.queria.io](https://queria.io/developers/company-resolver) | `autocomplete` `forward` `forwardBatch` `reverse` `security` `createJob` `job` `jobResult` |
| `@queria-io/client/routes` | [routes.queria.io](https://queria.io/developers/routes) | `isochrone` `route` `matrix` |
| `@queria-io/client/analytics` | [analytics.queria.io](https://queria.io/developers/analytics) | `stats` `statsPost` `threshold` `saturation` `saturationPost` `industries` |
| `@queria-io/client/profile` | [profile.queria.io](https://queria.io/developers/profile) | `point` `pointsBatch` `area` `areasBatch` `company` `companiesBatch` `financials` |
| `@queria-io/client/deflator` | [deflator.queria.io](https://queria.io/developers/deflator) | `series` `convert` `index` |
| `@queria-io/client/economic-impact` | [economic-impact.queria.io](https://queria.io/developers/economic-impact) | `tables` `table` `impact` |
| `@queria-io/client/subsidies` | [subsidies.queria.io](https://queria.io/developers/subsidies) | `subsidies` |

```js
import { places } from "@queria-io/client/places";

const api = places({ key: "qa_YOUR_KEY" });
const language = "en";
const { results } = await api.autocomplete({ q: "すたば", latitude: 35.6812, longitude: 139.7671, language });
if (results.length) {
  const { place } = await api.place(results[0].placeId, { language, include: ["contact", "industry"] });
  console.log(place.name, place.phone, place.brand);
}
```

- `key`: a browser key (`qa_`, with the page's origin registered) is sent as `?key=`. Any other key is sent as `Authorization: Bearer`; keep it on a server.
- `api` changes the base URL, and `fetch` the function that sends requests.
- An error from the API is thrown as the API's error class (`PlacesError`, `GeocoderError`, ...), with `status` and `code` (`invalid_request`, `invalid_key`, `rate_limited`, ...). All of them extend `QueriaError` from `@queria-io/client/core`.
- Every function takes `RequestInit` as its last argument; pass `{ signal }` to cancel a request.
- Show `source.attribution` where the results are shown. For `resolveEstablishment`, display every entry in the top-level `attribution` array.
- `places.batch` takes any number of IDs and asks for them 100 at a time. `places.nearbyPages(query)` yields every page of `nearby`, following `nextCursor`.
- `companyResolver.createJob(csv)` starts matching a large CSV (a Pro key only) and `jobResult(id)` returns the result as CSV text. Stop waiting when `job(id)` gives the status `"restart_required"`: the CSV has to be sent again.

### Request additional fields

Pass an array in `include`. The SDK joins the names with commas. Omitting `include` or passing an empty array returns the default fields.

For Places, `place` and `batch` return basic details such as the name, address and coordinates. Both accept the same groups in the URL query. Unrequested fields are absent. A requested field with no data is `null`, including lists such as `photos`.

| Group | Fields on `place` |
| --- | --- |
| `contact` | `phone`, `websites`, `openingHours` |
| `industry` | `brand`, `industryCode`, `industryDetailCode`, `industryDetailName` |
| `lines` | `lines` |
| `photos` | `photos` |
| `wikidata` | `wikidataId` |

For Profile, `point` and `pointsBatch` return `useDistrict`, `inundation.flood` and `elevation` by default. Add `pluvial_flood`, `storm_surge` or `tsunami` under `inundation`, or `landslide` and `liquefaction` at the top level. An unrequested layer is absent. A requested layer with no data has `value: null` and retains its coverage information.

```js
import { profile } from "@queria-io/client/profile";

const api = profile({ key: "qa_YOUR_KEY" });
const point = { latitude: 35.6812, longitude: 139.7671 };
const single = await api.point({ ...point, include: ["pluvial_flood", "storm_surge"] });
console.log(single.inundation.pluvialFlood?.value);

// Up to 50 points share one top-level include in the JSON body.
const { results } = await api.pointsBatch([point], { include: ["landslide", "liquefaction"] });
for (const result of results) {
  if (!("error" in result)) console.log(result.landslide?.value);
}
```

### Resolve an establishment's operator

Use `resolveEstablishment` with a disability welfare or long-term care service code and establishment number. Keep both as strings to preserve letters and leading zeroes. The date applies to the operator ledger. The name search uses the company index identified by `version`.

```js
import { companyResolver } from "@queria-io/client/company-resolver";

const api = companyResolver({ key: process.env.QUERIA_API_KEY });
const result = await api.resolveEstablishment({
  serviceCode: "110",
  establishmentNumber: "01A0000001",
  asOf: "2026-06-30",
  name: "○○事業所",
  address: "○○市",
});
console.log(result.candidates, result.relation, result.nameSearch, result.attribution);
```

Review the candidates before using a number. A `matched` value in `nameSearch.status` describes the name search only. If `conflict` is true, its match differs from the operator in the ledger. For `relation.reason` equal to `observed` or `prior`, use `relation.sourceUrl` to check the record. A publication date does not establish when the operator changed.

Two other reasons indicate review-only evidence. For `municipal`, the optional `relation.ownerBasis` distinguishes a number in the local government listing (`reported_number`), a unique name match (`unique_name`), or the only company of that name headquartered in the establishment’s municipality (`same_city`). For `related_service`, check `relation.supportingServiceCode` to see which other service at the same establishment supplied the number. Neither reason includes `observedDates` or triggers operator change notifications.

For `notice_review`, a newer notice about the same establishment number and service rules out relying on the earlier observation. Only name candidates remain. Check `relation.noticeAction` (designation, closure, suspension, resumption or conflicting notices), `relation.effectiveOn` and `relation.publishedOn` against `relation.sourceUrl`. Notices cover selected municipalities and dates.

For CSV jobs, use `api.createJob(csv, { mode: "site" })` with `service_code`, `establishment_number`, `as_of`, `name` and `address` columns. Use `nameColumn` and `addressColumn` to select different headers for the last two. Omit `addressKind`. The output columns are listed in `SiteResultColumn`. The `supporting_service_code` column applies only to `related_service`. The final columns are `owner_basis`, `notice_action`, `effective_on` and `published_on`.

### Profile units

`area` and `areasBatch` return the area of a municipality or small area in square meters. The SDK preserves the API value. To display it in km², divide by 1,000,000 and keep missing values separate from zero.

```js
import { profile } from "@queria-io/client/profile";

const api = profile({ key: "qa_YOUR_KEY" });
const { indicators } = await api.area("13101");
const squareMeters = indicators.area.value;
if (squareMeters !== null) console.log(squareMeters / 1_000_000, "km²");
```

| Profile field | Unit |
| --- | --- |
| `indicators.area.value` | m² |
| `indicators.nearestStationDistance?.value` | m |
| `indicators.residentialPriceMedian?.value`, `indicators.commercialPriceMedian?.value` | yen/m² |
| `elevation.value?.elevation` | m |
| `depthMin` and `depthMax` on each inundation layer's value and on each entry in `inundation.flood.value?.rivers` | m |

Station distance and median land prices are available only for small areas. Population density remains in people per km².

### Location API fields

Pass only the parameters defined for each endpoint. Unknown query parameters and JSON keys, including keys inside array items, cause a 400 `invalid_request` error.

- Places returns lists in `results`. Each successful batch item contains `place` and `source`. Pass `language` on each request for names in another language. The default is `ja`, regardless of `Accept-Language`.
- Company Resolver returns `results` from `autocomplete` and `forward`. Each `forwardBatch` item has the same shape as a single `forward` response. Read `batch.results[i].results` for the matches and `batch.results[i].source.version` for the index version. The status can still be `"candidates"`. A match can be a closed company: check its `status`. Only CSV responses include the `X-Data-Version` header.
- Geocoder (`forward`, `forwardBatch`) and Analytics (`statsPost`, `saturationPost`) accept `localGovernmentCode` as a string of five digits (`"13101"`) or six digits including the check digit (`"131016"`). Geocoder returns the five-digit `codes.cityCode` when you request codes. Analytics echoes the input in `properties.localGovernmentCode` for stats and `localGovernmentCode` for saturation.
- Distances are in meters. Read `distance` on nearby places, on the nearest geocoder address, in route properties and legs, and on the travel time matrix. Routes also reports `snapDistance` on snapped points and `properties.spacing` on isochrones. Analytics uses `catchmentRadius` for saturation.

[examples/](examples/) has one plain HTML page per API to copy from.

## Company and address fields of a form

`@queria-io/client/autofill` shows suggestions under the company name and address fields of a form, and fills the other fields when one is chosen. It imports nothing else.

The APIs take a Queria API key. Create one at [queria.io/settings/developer-keys](https://queria.io/settings/developer-keys), register the page's origin (such as `https://example.com`) on it, and pass it as `key` in the script's URL.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@queria-io/client@0.7/dist/autofill/define.js?key=qa_YOUR_KEY"></script>

<form>
  <input name="company" class="queria-company">
  <input name="corporate_number" class="queria-corporate-number">
  <input name="postal_code" class="queria-postal-code">
  <input name="address" class="queria-address">
  <input name="invoice_number" class="queria-invoice-number">
</form>
```

- `queria-company` suggests companies by name from [company-resolver](https://github.com/queria-io/company-resolver). Choosing one fills the fields of the same form: `queria-company` (the registered name), `queria-corporate-number`, `queria-company-kana`, `queria-address` (the head office), `queria-postal-code` (the head office's, as the National Tax Agency publishes it) and `queria-invoice-number` (the qualified invoice issuer number, while it is registered). Leave out the fields the form does not have.
- `queria-address` suggests prefectures, cities, towns and block numbers from the geocoder as the address is typed. Choosing one fills `queria-address` and, from a town on, `queria-postal-code`.
- Postal codes are written as `102-0094`. Fields are filled as if typed, with `input` and `change` events, so frameworks that listen to input events see the values. Outside a form, the fields of the whole page are filled.
- The list is `ul.queria-autofill`, with `li[aria-selected=true]` for the option chosen by the arrow keys; style them to match the page.

With a bundler, `autofill(root, options)` from `@queria-io/client/autofill` starts it for `root` and returns a function that stops it. `options` sets `key` (the API key), `limit` (1 to 10, 8 by default), `delay` (milliseconds after the last key, 200 by default), `companyApi` and `geocoderApi`. A page with a Content Security Policy needs `https://company-resolver.queria.io` and `https://geocoder.queria.io` in `connect-src`.
