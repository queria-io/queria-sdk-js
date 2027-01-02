// Suggestions for the company name and address fields of a form, from Queria's company-resolver and geocoder.
// Choosing a company fills the other fields of the same form by their class names.
// This module imports nothing, so a page that loads it from a CDN loads nothing else.

export type AutofillOptions = {
  /** Public browser key only. Register the page's origin on the key at https://queria.io/settings/keys */
  key?: string;
  /** Base URL of company-resolver */
  companyApi?: string;
  /** Base URL of the geocoder */
  geocoderApi?: string;
  /** How many suggestions to show (1 to 10) */
  limit?: number;
  /** Milliseconds to wait after the last key before asking */
  delay?: number;
  fetch?: typeof fetch;
};

export type Suggestion = { label: string; value?: string; detail: string; fill: (signal: AbortSignal) => Promise<Fields> };

/** Values to put in the fields, by the field's name (its class is `queria-<name>`) */
export type Fields = Partial<Record<FieldName, string>>;

export const FIELDS = ["company", "corporate-number", "company-kana", "postal-code", "address", "invoice-number"] as const;
export type FieldName = (typeof FIELDS)[number];

type Company = { legal_entity_number: string; name: string; furigana?: string | null; prefecture?: string | null; city?: string | null };
type Reverse = Company & {
  status: "active" | "closed";
  /** The head office's postal code as the National Tax Agency publishes it (7 digits) */
  postal_code?: string | null;
  street_number: string | null;
  invoice?: { registration_number: string; status: string } | null;
};
type Place = { address: string; level: string; postal_code: string | null };

const DEFAULTS = {
  companyApi: "https://company-resolver.queria.io",
  geocoderApi: "https://geocoder.queria.io",
  key: "",
  limit: 8,
  delay: 200,
};

const getJson = async <T>(f: typeof fetch, url: string, signal: AbortSignal): Promise<T> => {
  const res = await f(url, { signal });
  if (!res.ok) throw new Error(`Lookup failed (HTTP ${res.status})`);
  return (await res.json()) as T;
};

const url = (o: Required<AutofillOptions>, base: string, path: string, params: Record<string, string | number>) =>
  `${base}${path}?${new URLSearchParams([
    ...Object.entries(params).map(([k, v]) => [k, String(v)]),
    ...(o.key ? [["key", o.key]] : []),
  ])}`;

/** 1020094 → 102-0094 */
export const postalCode = (code: string | null | undefined): string | undefined =>
  code ? `${code.slice(0, 3)}-${code.slice(3)}` : undefined;

/**
 * The fields a company fills, all from its reverse lookup.
 * A field the company has no value for is emptied, so that it never keeps the value of the company chosen before.
 */
export const companyFields = async (
  o: Required<AutofillOptions>,
  c: Company,
  signal: AbortSignal,
): Promise<Fields> => {
  const r = await getJson<Reverse>(o.fetch, url(o, o.companyApi, "/v1/reverse", { legal_entity_number: c.legal_entity_number }), signal);
  if (r.status !== "active" || r.legal_entity_number !== c.legal_entity_number) throw new Error("Company unavailable");
  return {
    company: r.name,
    "corporate-number": r.legal_entity_number,
    "company-kana": r.furigana ?? "",
    address: [r.prefecture, r.city, r.street_number].map((s) => s ?? "").join("").normalize("NFKC"),
    "postal-code": postalCode(r.postal_code) ?? "",
    "invoice-number": r.invoice?.status === "registered" ? r.invoice.registration_number : "",
  };
};

export const companySuggestions = async (o: Required<AutofillOptions>, q: string, signal: AbortSignal, session?: string): Promise<Suggestion[]> => {
  const { results } = await getJson<{ results: Company[] }>(o.fetch, url(o, o.companyApi, "/v1/autocomplete", { name: q, limit: o.limit, ...(session && { session }) }), signal);
  return results.map((c) => ({
    label: c.name,
    detail: [c.prefecture, c.city].map((s) => s ?? "").join(""),
    fill: (s) => companyFields(o, c, s),
  }));
};

export const addressSuggestions = async (o: Required<AutofillOptions>, q: string, signal: AbortSignal, session?: string): Promise<Suggestion[]> => {
  const { results } = await getJson<{ results: Place[] }>(o.fetch, url(o, o.geocoderApi, "/v1/autocomplete", { address: q, limit: o.limit, ...(session && { session }) }), signal);
  return results.map((p) => ({
    label: p.address,
    detail: "",
    // A prefecture or a city has no postal code: empty the field rather than keep the one of the address before
    fill: async () => ({ address: p.address, "postal-code": postalCode(p.postal_code) ?? "" }),
  }));
};

type Postal = {
  postal_code: string;
  prefecture: string;
  city: string;
  town: string | null;
  town_raw: string | null;
  building: string | null;
  floor: string | null;
  office_name: string | null;
  address_detail: string | null;
};

const postalSuggestions = async (o: Required<AutofillOptions>, q: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const code = q.normalize("NFKC").replace(/^(\d{3})-(\d{4})$/, "$1$2");
  if (!/^\d{7}$/.test(code)) return [];
  const { results } = await getJson<{ results: Postal[] }>(o.fetch, url(o, o.geocoderApi, `/v1/postal-codes/${code}`, {}), signal);
  const value = postalCode(code);
  return results.filter((p) => p.postal_code === code).map((p) => {
    const address = [p.prefecture, p.city, p.town, p.address_detail, p.building, p.floor].join("");
    return {
      label: address,
      value,
      detail: [p.office_name, p.town_raw !== p.town ? p.town_raw : null].filter(Boolean).join(" "),
      fill: async () => ({ address }),
    };
  });
};

const SOURCES = { company: companySuggestions, address: addressSuggestions, postal: postalSuggestions } as const;
type Kind = keyof typeof SOURCES;

// Nodes are told apart by nodeType and localName, not instanceof: a document in another frame
// (autofill(iframe.contentDocument)) has its own HTMLInputElement and Document classes
const isNode = (x: unknown): x is Node => typeof x === "object" && x !== null && typeof (x as Node).nodeType === "number";
const isDocument = (x: Node): x is Document => x.nodeType === 9;
const isForm = (x: unknown): x is HTMLFormElement => isNode(x) && x.nodeType === 1 && "localName" in x && x.localName === "form";
const isInput = (x: unknown): x is HTMLInputElement => isNode(x) && x.nodeType === 1 && (x as Element).localName === "input";

const kindOf = (el: unknown): Kind | null => {
  if (!isInput(el)) return null;
  if (el.classList.contains("queria-company")) return "company";
  if (el.classList.contains("queria-address")) return "address";
  if (el.matches(".queria-postal-code[data-queria-lookup]")) return "postal";
  return null;
};

const group = (el: Element) => el.closest("[data-queria-group],form") ?? el.ownerDocument;

/** The input events this module sends, so that filling a field does not ask for suggestions */
const ours = new WeakSet<Event>();

const send = (el: Element, type: string) => {
  const e = new (el.ownerDocument.defaultView?.Event ?? Event)(type, { bubbles: true });
  ours.add(e);
  el.dispatchEvent(e);
};

/** Set a field's value as typing would, so that frameworks that listen to input events see it */
const setValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const view = el.ownerDocument.defaultView;
  const proto = el.localName === "textarea" ? view?.HTMLTextAreaElement.prototype : view?.HTMLInputElement.prototype;
  if (proto) Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  else el.value = value;
  send(el, "input");
  send(el, "change");
};

/** Put the values in the fields of the same form (or the page, outside a form), except the fields in `skip` */
export const fillFields = (from: Element, fields: Fields, skip: ReadonlySet<Element> = new Set()): void => {
  const scope = group(from);
  Object.entries(fields).forEach(([name, value]) =>
    scope
      .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`input.queria-${name}, textarea.queria-${name}`)
      .forEach((el) => group(el) === scope && !skip.has(el) && setValue(el, value)),
  );
};

const STYLE = `.queria-autofill{position:absolute;z-index:2147483647;margin:0;padding:4px 0;list-style:none;background:#fff;color:#111;border:1px solid #ccc;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.12);font:14px/1.4 system-ui,sans-serif;max-height:320px;overflow:auto}
.queria-autofill li{padding:6px 10px;cursor:pointer}
.queria-autofill li[aria-selected=true]{background:#eef}
.queria-autofill small{display:block;color:#666;font-size:12px}`;

/** The documents given the style sheet as a constructed sheet */
const styled = new WeakSet<Document>();

const ensureStyle = (doc: Document) => {
  if (styled.has(doc) || doc.getElementById("queria-autofill-style")) return;
  const Sheet = doc.defaultView?.CSSStyleSheet;
  // A constructed sheet is not blocked by a Content Security Policy that forbids style elements
  if (Sheet && "adoptedStyleSheets" in doc) {
    const sheet = new Sheet();
    sheet.replaceSync(STYLE);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    styled.add(doc);
    return;
  }
  const style = doc.createElement("style");
  style.id = "queria-autofill-style";
  style.textContent = STYLE;
  doc.head.append(style);
};

/** Shared by every autofill() on the page, so that two of them never give two lists the same id */
let uid = 0;

type Open = { input: HTMLInputElement; list: HTMLUListElement; items: Suggestion[]; active: number };

/**
 * Show suggestions under every `input.queria-company` and `input.queria-address` in `root`, including inputs added later.
 * Returns a function that stops it.
 */
export const autofill = (root: Document | HTMLElement = document, options: AutofillOptions = {}): (() => void) => {
  // An option given as undefined keeps its default
  const given = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) as AutofillOptions;
  const merged = { ...DEFAULTS, ...given };
  const o: Required<AutofillOptions> = {
    ...merged,
    // 1 to 10, as documented; a limit that is not a number keeps the default
    limit: Number.isNaN(Math.floor(merged.limit)) ? DEFAULTS.limit : Math.min(10, Math.max(1, Math.floor(merged.limit))),
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
  };
  const doc = isDocument(root) ? root : root.ownerDocument;
  ensureStyle(doc);
  let open: Open | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The suggestion request still waiting */
  let pending: AbortController | null = null;
  // A shipping choice must not cancel an outstanding company lookup in a different group.
  const fills = new Map<Element | Document, { ac: AbortController; input: HTMLInputElement; typed: Set<Element> }>();
  const selected = new WeakMap<HTMLInputElement, Fields>();
  const postalAddresses = new WeakMap<Element | Document, string>();
  const clearPostalAddress = (input: HTMLInputElement) => {
    const scope = group(input);
    const address = postalAddresses.get(scope);
    postalAddresses.delete(scope);
    if (!address) return;
    scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input.queria-address, textarea.queria-address").forEach((el) => {
      if (group(el) === scope && el.value === address) setValue(el, "");
    });
  };
  const clearCompany = (input: HTMLInputElement) => {
    const old = selected.get(input);
    selected.delete(input);
    const scope = group(input);
    for (const name of ["corporate-number", "invoice-number", "company-kana", "postal-code", "address"] as const) {
      const identifier = name === "corporate-number" || name === "invoice-number" || name === "company-kana";
      scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`input.queria-${name}, textarea.queria-${name}`).forEach((el) => {
        if (group(el) === scope && el.value && (identifier || el.value === old?.[name])) setValue(el, "");
      });
    }
  };
  /** The id of each input's list, so that a page's own aria-controls never names our list */
  const ids = new WeakMap<HTMLInputElement, string>();
  const sessions = new WeakMap<HTMLInputElement, string>();
  const sessionFor = (input: HTMLInputElement) => {
    const id = sessions.get(input) ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
    sessions.set(input, id);
    return id;
  };

  const close = () => {
    open?.list.remove();
    open?.input.setAttribute("aria-expanded", "false");
    open?.input.removeAttribute("aria-activedescendant");
    open = null;
  };

  const highlight = (i: number) => {
    if (!open) return;
    open.active = i;
    [...open.list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    const li = open.list.querySelectorAll("li")[i];
    if (li) {
      open.input.setAttribute("aria-activedescendant", li.id);
      // Scroll the list only: scrollIntoView would also scroll the page, and a page scroll closes the list
      const { list } = open;
      const top = li.offsetTop;
      const bottom = top + li.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    } else open.input.removeAttribute("aria-activedescendant");
  };

  const choose = (input: HTMLInputElement, s: Suggestion) => {
    close();
    // A suggestion request still waiting would reopen the list
    clearTimeout(timer);
    pending?.abort();
    const scope = group(input);
    fills.get(scope)?.ac.abort();
    const ac = new AbortController();
    const typed = new Set<Element>();
    fills.set(scope, { ac, input, typed });
    sessions.delete(input);
    if (kindOf(input) === "company") {
      // An unavailable new choice must never retain a previous company's identifiers.
      clearCompany(input);
    }
    setValue(input, s.value ?? s.label);
    s.fill(ac.signal)
      .then((fields) => {
        if (ac.signal.aborted || group(input) !== scope) return;
        if (kindOf(input) === "company") selected.set(input, fields);
        if (fields.address && ![...typed].some((field) => field.matches(".queria-address"))) {
          postalAddresses.set(scope, fields.address);
        }
        fillFields(input, fields, typed);
      })
      .catch(() => undefined)
      .finally(() => {
        if (fills.get(scope)?.ac === ac) fills.delete(scope);
      });
  };

  const show = (input: HTMLInputElement, items: Suggestion[]) => {
    close();
    if (items.length === 0 || doc.activeElement !== input) return;
    const list = doc.createElement("ul");
    list.className = "queria-autofill";
    let id = ids.get(input);
    if (!id) ids.set(input, (id = `queria-autofill-${++uid}`));
    list.id = id;
    list.setAttribute("role", "listbox");
    // Keep the focus in the input when the list's scrollbar is pressed, or the list would close
    list.addEventListener("mousedown", (e) => e.preventDefault());
    items.forEach((s, i) => {
      const li = doc.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.append(s.label);
      if (s.detail) li.append(Object.assign(doc.createElement("small"), { textContent: s.detail }));
      // mousedown, not click: the input would lose focus first and close the list
      li.addEventListener("mousedown", () => choose(input, s));
      list.append(li);
    });
    const r = input.getBoundingClientRect();
    // Set here, not only in the style sheet, so the list is placed under the input even where a
    // Content Security Policy blocks the style element
    Object.assign(list.style, { position: "absolute", zIndex: "2147483647", boxSizing: "border-box", left: "0px", top: "0px", minWidth: `${r.width}px` });
    // Inside a modal dialog or a popover (the top layer), a list outside it would be hidden behind it and not clickable
    (input.closest("dialog, [popover]") ?? doc.body).append(list);
    // Keep the list inside the window, or inside the dialog or popover it is in (which would clip it and scroll):
    // below the input when it fits there, else on the side with more room, no taller than that room
    const box = input.closest("dialog, [popover]")?.getBoundingClientRect();
    const view = doc.defaultView;
    const top = Math.max(box?.top ?? 0, 0);
    const bottom = Math.min(box?.bottom ?? Infinity, view?.innerHeight ?? Infinity);
    const below = bottom - r.bottom;
    const above = r.top - top;
    const height = list.getBoundingClientRect().height;
    const up = height > below && above > below;
    list.style.maxHeight = `${Math.max(0, Math.min(320, (up ? above : below) - 8))}px`;
    // Move the list by where it landed, whatever element it is positioned against
    const at = list.getBoundingClientRect();
    const y = up ? r.top - list.getBoundingClientRect().height : r.bottom;
    Object.assign(list.style, { left: `${r.left - at.left}px`, top: `${y - at.top}px` });
    input.setAttribute("aria-controls", list.id);
    input.setAttribute("aria-expanded", "true");
    open = { input, list, items, active: -1 };
  };

  let asking: HTMLInputElement | undefined;
  const ask = (input: HTMLInputElement, kind: Kind) => {
    clearTimeout(timer);
    pending?.abort();
    // Typing again in the field a suggestion was chosen in drops that choice's lookups;
    // typing in another field keeps them, and they leave that field as typed
    const filling = fills.get(group(input));
    if (filling?.input === input) filling.ac.abort();
    if (selected.has(input)) clearCompany(input);
    if (kind === "postal") clearPostalAddress(input);
    // Previously highlighted results must not be selectable during the debounce.
    close();
    asking = input;
    const q = input.value.trim();
    if (q === "") {
      sessions.delete(input);
      return close();
    }
    timer = setTimeout(() => {
      const ac = (pending = new AbortController());
      SOURCES[kind](o, q, ac.signal, kind === "postal" ? undefined : sessionFor(input))
        .then((items) => !ac.signal.aborted && show(input, items))
        .catch(() => !ac.signal.aborted && close());
    }, o.delay);
  };

  const onInput = (e: Event) => {
    if (ours.has(e)) return;
    if (isNode(e.target) && e.target.nodeType === 1) {
      const el = e.target as Element;
      const scope = group(el);
      const typed = fills.get(scope)?.typed;
      typed?.add(el);
      // A delayed company lookup must not combine one of its fields with
      // a different address or postal code the person just entered.
      if (el.matches(".queria-address")) postalAddresses.delete(scope);
      if (typed && el.matches(".queria-address, .queria-postal-code")) {
        scope.querySelectorAll(".queria-address, .queria-postal-code").forEach((field) => {
          if (group(field) === scope) typed.add(field);
        });
      }
    }
    const kind = kindOf(e.target);
    if (kind && isInput(e.target)) ask(e.target, kind);
  };

  const onReset = (e: Event) => {
    const form = e.target;
    if (!isForm(form)) return;
    if (asking?.form === form) {
      clearTimeout(timer);
      pending?.abort();
      close();
    }
    for (const [scope, fill] of fills) {
      if (fill.input.form === form) {
        fill.ac.abort();
        fills.delete(scope);
      }
    }
    for (const input of form.querySelectorAll("input")) {
      sessions.delete(input);
      selected.delete(input);
      postalAddresses.delete(group(input));
    }
  };

  const onFocus = (e: Event) => {
    if (!isInput(e.target) || !kindOf(e.target)) return;
    const input = e.target;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("autocomplete", "off");
  };

  const onKey = (e: KeyboardEvent) => {
    // Keys that pick and confirm an IME conversion (Japanese input) are not for the list
    if (e.isComposing || e.keyCode === 229) return;
    // Escape before the list has opened also stops the request that would open it
    if (!open && e.key === "Escape" && kindOf(e.target)) {
      clearTimeout(timer);
      pending?.abort();
      return;
    }
    if (!open || e.target !== open.input) return;
    const n = open.items.length;
    const chosen = open.items[open.active];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      highlight(e.key === "ArrowDown" ? (open.active + 1) % n : open.active <= 0 ? n - 1 : open.active - 1);
    } else if (e.key === "Enter" && chosen) {
      e.preventDefault();
      choose(open.input, chosen);
    } else if (e.key === "Escape") {
      // Escape closes only the list, not the modal dialog the input is in
      e.preventDefault();
      clearTimeout(timer);
      pending?.abort();
      close();
    }
  };

  const onBlur = (e: Event) => {
    if (!isInput(e.target) || !kindOf(e.target)) return;
    sessions.delete(e.target);
    clearTimeout(timer);
    pending?.abort();
    if (e.target === open?.input) close();
    asking = undefined;
  };
  // The list is placed under the input once, so close it when anything else scrolls or the window is resized
  // (an input scrolls its own text while it is typed in, which moves nothing)
  const onMove = (e: Event) =>
    open && e.target !== open.input && !(isNode(e.target) && open.list.contains(e.target)) && close();
  const view = doc.defaultView;

  root.addEventListener("reset", onReset);
  root.addEventListener("input", onInput);
  root.addEventListener("focusin", onFocus);
  root.addEventListener("keydown", onKey as EventListener);
  root.addEventListener("focusout", onBlur);
  doc.addEventListener("scroll", onMove, true);
  view?.addEventListener("resize", onMove);
  return () => {
    close();
    clearTimeout(timer);
    pending?.abort();
    for (const { ac } of fills.values()) ac.abort();
    fills.clear();
    root.removeEventListener("reset", onReset);
    root.removeEventListener("input", onInput);
    root.removeEventListener("focusin", onFocus);
    root.removeEventListener("keydown", onKey as EventListener);
    root.removeEventListener("focusout", onBlur);
    doc.removeEventListener("scroll", onMove, true);
    view?.removeEventListener("resize", onMove);
  };
};
