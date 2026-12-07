# Examples

One page per Queria API, written in plain HTML and JavaScript with no build step. Each page calls the API's main endpoints and shows the result, so it can be copied as a starting point. The same features can be tried on [queria.io/developers](https://queria.io/developers).

| Page | API | What it does |
| --- | --- | --- |
| [places](places/index.html) | [Places](https://places.queria.io/docs) | Autocomplete near the map's center, places of a type in the map view, and a place's details. Uses `@queria-io/client/places` |
| [geocoder](geocoder/index.html) | [Geocoder](https://geocoder.queria.io/docs) | Address suggestions, address to point with codes, and point to address |
| [company-resolver](company-resolver/index.html) | [Company Resolver](https://company-resolver.queria.io/docs) | Company name suggestions, name and address to corporate numbers, and a company's current record |
| [profile](profile/index.html) | [Profile](https://profile.queria.io/docs) | Zoning and hazards at a point, and the indicators of its municipality |
| [routes](routes/index.html) | [Routes](https://routes.queria.io/docs) | Isochrones and routes, drawn with `@queria-io/maps` |
| [analytics](analytics/index.html) | [Analytics](https://analytics.queria.io/docs) | 250 m meshes with room for one more shop, and the population and facilities in a circle |
| [deflator](deflator/index.html) | [Deflator](https://deflator.queria.io/docs) | An amount converted to another period's prices, and the index series |
| [economic-impact](economic-impact/index.html) | [Economic Impact](https://economic-impact.queria.io/docs) | Direct and ripple effects of new demand in a sector |
| [subsidy-search](subsidy-search/index.html) | [Subsidy Search](https://subsidy-search.queria.io/docs) | Open subsidies a company may apply for, from its corporate number |

## Run

Serve this folder and open a page with your API key in the URL:

```bash
npx serve examples
# http://localhost:3000/places/?key=qa_YOUR_KEY
```

Create a key at [queria.io/settings/developer-keys](https://queria.io/settings/developer-keys) and register the page's origin (such as `http://localhost:3000`) on it. `_call.js` adds the key to every request and throws the API's error message; `style.css` is only the layout of the examples.
