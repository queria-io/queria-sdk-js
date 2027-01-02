// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { autofill, postalCode } from "./index.js";

const ANSWERS: Record<string, unknown> = {
  "/v1/autocomplete?name=": { results: [{ legal_entity_number: "1000000000001", name: "見本商事株式会社", prefecture: "愛知県", city: "名古屋市" }] },
  "/v1/reverse": {
    status: "active",
    legal_entity_number: "1000000000001",
    name: "見本商事株式会社",
    furigana: "ミホンショウジ",
    prefecture: "愛知県",
    city: "名古屋市",
    postal_code: "4710001",
    street_number: "見本町１番地",
    invoice: { registration_number: "T1000000000001", status: "registered" },
  },
  "/v1/autocomplete?address=": { results: [{ address: "東京都千代田区紀尾井町", level: "machiaza", postal_code: "1020094" }] },
};

const fakeFetch = vi.fn(async (url: string) => {
  const key = Object.keys(ANSWERS).find((k) => url.includes(k));
  return new Response(JSON.stringify(key ? ANSWERS[key] : {}), { status: key ? 200 : 404 });
});

const FORM = `<form>
  <input class="queria-company"><input class="queria-corporate-number"><input class="queria-company-kana">
  <input class="queria-postal-code"><input class="queria-address"><input class="queria-invoice-number">
</form>`;

const field = (name: string) => {
  const el = document.querySelector<HTMLInputElement>(`.queria-${name}`);
  if (!el) throw new Error(`no field ${name}`);
  return el;
};

const type = (input: HTMLInputElement, value: string) => {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const key = (input: HTMLInputElement, k: string) => input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

let stop = () => {};
afterEach(() => {
  stop();
  fakeFetch.mockClear();
  document.body.innerHTML = "";
});

const start = () => {
  document.body.innerHTML = FORM;
  stop = autofill(document, { fetch: fakeFetch as unknown as typeof fetch, delay: 0 });
};

describe("autofill", () => {
  it("shows nothing when the API refuses the call", async () => {
    document.body.innerHTML = FORM;
    const refused = vi.fn(async () => new Response("{}", { status: 429 }));
    stop = autofill(document, { fetch: refused as unknown as typeof fetch, delay: 0 });
    type(field("address"), "東京都");
    await vi.waitFor(() => expect(refused).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    expect(document.querySelectorAll(".queria-autofill li")).toHaveLength(0);
  });

  it("sends the API key with every call", async () => {
    document.body.innerHTML = FORM;
    stop = autofill(document, { fetch: fakeFetch as unknown as typeof fetch, delay: 0, key: "qa_test" });
    type(field("address"), "東京都");
    await vi.waitFor(() => expect(fakeFetch).toHaveBeenCalled());
    expect(String(fakeFetch.mock.calls[0]?.[0])).toContain("key=qa_test");
  });

  it("fills the form from the company chosen", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelectorAll(".queria-autofill li")).toHaveLength(1));
    expect(document.querySelector(".queria-autofill li")?.textContent).toBe("見本商事株式会社愛知県名古屋市");
    key(field("company"), "ArrowDown");
    key(field("company"), "Enter");
    await vi.waitFor(() => expect(field("postal-code").value).toBe("471-0001"));
    expect(field("company").value).toBe("見本商事株式会社");
    expect(field("corporate-number").value).toBe("1000000000001");
    expect(field("company-kana").value).toBe("ミホンショウジ");
    expect(field("address").value).toBe("愛知県名古屋市見本町1番地");
    expect(field("invoice-number").value).toBe("T1000000000001");
    expect(document.querySelector(".queria-autofill")).toBeNull();
    // One lookup fills every field, and filling the address field does not ask the geocoder for suggestions
    expect(fakeFetch.mock.calls.map(([u]) => new URL(u).pathname)).toEqual(["/v1/autocomplete", "/v1/reverse"]);
  });

  it("keeps a field typed in while the company's lookups run, and fills the rest", async () => {
    let release = () => {};
    const slow = vi.fn(async (url: string) => {
      if (url.includes("/v1/reverse")) await new Promise<void>((r) => (release = r));
      return fakeFetch(url);
    });
    document.body.innerHTML = FORM;
    stop = autofill(document, { fetch: slow as unknown as typeof fetch, delay: 0 });
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill li")).not.toBeNull());
    key(field("company"), "ArrowDown");
    key(field("company"), "Enter");
    await vi.waitFor(() => expect(slow.mock.calls.some(([u]) => u.includes("/v1/reverse"))).toBe(true));
    type(field("address"), "手で書いた住所");
    release();
    await vi.waitFor(() => expect(field("corporate-number").value).toBe("1000000000001"));
    expect(field("address").value).toBe("手で書いた住所");
    expect(field("postal-code").value).toBe("");
  });

  it("cancels a pending choice when the form resets", async () => {
    document.body.innerHTML = FORM;
    let finish = () => {};
    const reverse = new Promise<void>((resolve) => { finish = resolve; });
    const fetch: typeof globalThis.fetch = async (url) => {
      if (String(url).includes("/reverse")) await reverse;
      return fakeFetch(String(url));
    };
    stop = autofill(document, { fetch, delay: 0 });
    const company = field("company");
    type(company, "見本");
    await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
    key(company, "ArrowDown");
    key(company, "Enter");
    company.form?.reset();
    finish();
    await vi.waitFor(() => expect(fakeFetch).toHaveBeenCalledTimes(2));
    expect(company.value).toBe("");
    expect(field("corporate-number").value).toBe("");
  });

  it("does not keep a previous list while another name is pending", async () => {
    start();
    const company = field("company");
    type(company, "見本");
    await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
    key(company, "ArrowDown");
    type(company, "別会社");
    key(company, "Enter");
    expect(company.value).toBe("別会社");
    expect(document.querySelector("[role=option]")).toBeNull();
  });

  it("works on the document of another frame", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const doc = frame.contentDocument;
    if (!doc) throw new Error("no frame document");
    doc.body.innerHTML = FORM;
    stop = autofill(doc, { fetch: fakeFetch as unknown as typeof fetch, delay: 0 });
    const company = doc.querySelector<HTMLInputElement>(".queria-company");
    if (!company) throw new Error("no field");
    company.focus();
    company.value = "見本";
    company.dispatchEvent(new (doc.defaultView?.Event ?? Event)("input", { bubbles: true }));
    await vi.waitFor(() => expect(doc.querySelector(".queria-autofill li")).not.toBeNull());
  });

  it("fills the postal code from the address chosen", async () => {
    start();
    type(field("address"), "東京都千代田区紀尾");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill li")).not.toBeNull());
    document.querySelector(".queria-autofill li")?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await vi.waitFor(() => expect(field("postal-code").value).toBe("102-0094"));
    expect(field("address").value).toBe("東京都千代田区紀尾井町");
  });

  it("closes the list on Escape and when the field is emptied", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    key(field("company"), "Escape");
    expect(document.querySelector(".queria-autofill")).toBeNull();
    type(field("company"), "");
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it("does not reopen the list from a request still waiting after Escape or a choice", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    type(field("company"), "見本商");
    key(field("company"), "Escape");
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelector(".queria-autofill")).toBeNull();

    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    type(field("company"), "見本商");
    expect(document.querySelector(".queria-autofill")).toBeNull();
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    key(field("company"), "ArrowDown");
    key(field("company"), "Enter");
    await vi.waitFor(() => expect(field("postal-code").value).toBe("471-0001"));
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelector(".queria-autofill")).toBeNull();
  });

  it("does not open the list after Escape pressed before it opened", async () => {
    document.body.innerHTML = FORM;
    stop = autofill(document, { fetch: fakeFetch as unknown as typeof fetch, delay: 10 });
    type(field("company"), "見本");
    key(field("company"), "Escape");
    await new Promise((r) => setTimeout(r, 30));
    expect(fakeFetch).not.toHaveBeenCalled();
    expect(document.querySelector(".queria-autofill")).toBeNull();
  });

  it("keeps the defaults for options given as undefined", async () => {
    document.body.innerHTML = FORM;
    stop = autofill(document, { fetch: fakeFetch as unknown as typeof fetch, delay: 0, companyApi: undefined });
    type(field("company"), "見本");
    await vi.waitFor(() => expect(fakeFetch).toHaveBeenCalled());
    expect(fakeFetch.mock.calls[0]?.[0]).toMatch(/^https:\/\/company-resolver\.queria\.io\/v1\/autocomplete\?/);
  });

  it("leaves the keys of an IME conversion to the IME", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    const ime = (k: string) =>
      field("company").dispatchEvent(new KeyboardEvent("keydown", { key: k, isComposing: true, bubbles: true }));
    ime("ArrowDown");
    ime("Enter");
    expect(document.querySelector(".queria-autofill li[aria-selected=true]")).toBeNull();
    expect(document.querySelector(".queria-autofill")).not.toBeNull();
  });

  it("closes the list when the page scrolls, but not when the list does", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    document.querySelector(".queria-autofill")?.dispatchEvent(new Event("scroll"));
    expect(document.querySelector(".queria-autofill")).not.toBeNull();
    document.dispatchEvent(new Event("scroll"));
    expect(document.querySelector(".queria-autofill")).toBeNull();
  });

  it("empties the fields the company chosen has no value for", async () => {
    const reverse = ANSWERS["/v1/reverse"];
    ANSWERS["/v1/reverse"] = { ...(reverse as object), furigana: null, invoice: null };
    try {
      start();
      field("company-kana").value = "マエノカイシャ";
      field("invoice-number").value = "T9999999999999";
      type(field("company"), "見本");
      await vi.waitFor(() => expect(document.querySelector(".queria-autofill li")).not.toBeNull());
      key(field("company"), "ArrowDown");
      key(field("company"), "Enter");
      await vi.waitFor(() => expect(field("postal-code").value).toBe("471-0001"));
      expect(field("company-kana").value).toBe("");
      expect(field("invoice-number").value).toBe("");
    } finally {
      ANSWERS["/v1/reverse"] = reverse;
    }
  });

  it("keeps Escape on an open list from closing the dialog around it", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector(".queria-autofill")).not.toBeNull());
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    field("company").dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector(".queria-autofill")).toBeNull();
  });

  it("ignores other inputs", async () => {
    start();
    type(field("corporate-number"), "118");
    await new Promise((r) => setTimeout(r, 10));
    expect(fakeFetch).not.toHaveBeenCalled();
  });
});

describe("postalCode", () => {
  it("puts a hyphen after the third digit", () => expect(postalCode("1020094")).toBe("102-0094"));
  it("keeps a missing code missing", () => expect(postalCode(null)).toBeUndefined());
});

describe("postal lookup and field groups", () => {
  const postalForm = () => {
    document.body.innerHTML = FORM.replace("</form>", `
      <fieldset data-queria-group>
        <input class="queria-postal-code" data-queria-lookup>
        <input class="queria-address">
      </fieldset></form>`);
    const shipping = document.querySelector<HTMLInputElement>("[data-queria-lookup]")!;
    const address = document.querySelector<HTMLInputElement>("fieldset .queria-address")!;
    return { shipping, address };
  };

  it("only queries opted-in complete codes, keeps all candidates and waits for a selection", async () => {
    const { shipping, address } = postalForm();
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [
      { postal_code: "0123456", prefecture: "北海道", city: "○○市", town: "甲", town_raw: "甲（１〜３丁目）" },
      { postal_code: "0123456", prefecture: "北海道", city: "○○市", town: "乙", building: "○○ビル", floor: "２階", office_name: "見本社" },
    ] }));
    stop = autofill(document, { fetch, limit: 1, delay: 0 });
    type(field("postal-code"), "0123456");
    type(shipping, "012345");
    await new Promise((r) => setTimeout(r, 15));
    expect(fetch).not.toHaveBeenCalled();
    type(shipping, "０１２－３４５６");
    await vi.waitFor(() => expect(document.querySelectorAll("[role=option]")).toHaveLength(2));
    expect(new URL(String(fetch.mock.calls[0][0])).pathname).toBe("/v1/postal-codes/0123456");
    expect(document.querySelector("small")?.textContent).toContain("１〜３丁目");
    expect(address.value).toBe("");
    key(shipping, "ArrowUp");
    key(shipping, "Enter");
    await vi.waitFor(() => expect(address.value).toBe("北海道○○市乙○○ビル２階"));
    expect(shipping.value).toBe("012-3456");
    expect(field("postal-code").value).toBe("0123456");
    expect(field("address").value).toBe("");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404, 429, 503])("drops an autofilled destination after a postal edit and allows typing on %i", async (status) => {
    const { shipping, address } = postalForm();
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status }));
    fetch.mockResolvedValueOnce(Response.json({ results: [{ postal_code: "0123456", prefecture: "○○県", city: "○○市", town: "東町" }] }));
    stop = autofill(document, { fetch, delay: 0 });
    type(shipping, "0123456");
    await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
    key(shipping, "ArrowDown");
    key(shipping, "Enter");
    await vi.waitFor(() => expect(address.value).toBe("○○県○○市東町"));
    type(shipping, "7654321");
    expect(address.value).toBe("");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(document.querySelector("[role=option]")).toBeNull();
    type(address, "手入力");
    type(shipping, "012");
    expect(address.value).toBe("手入力");
  });

  it("clears the paired address after a postal edit, but preserves a manual correction", async () => {
    const { shipping, address } = postalForm();
    stop = autofill(document, { fetch: (url) => fakeFetch(String(url)), delay: 0 });
    for (const manual of [false, true]) {
      type(address, "東京");
      await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
      key(address, "ArrowDown");
      key(address, "Enter");
      await vi.waitFor(() => expect(shipping.value).toBe("102-0094"));
      if (manual) type(address, "手入力");
      type(shipping, "123");
      expect(address.value).toBe(manual ? "手入力" : "");
    }
  });

  it("ignores responses for another postal code", async () => {
    const { shipping } = postalForm();
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [{ postal_code: "7654321", town: "別町" }] }));
    stop = autofill(document, { fetch, delay: 0 });
    type(shipping, "0123456");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(document.querySelector("[role=option]")).toBeNull();
  });

  it("keeps shipping fields separate from the head office and allows manual entry after a 404", async () => {
    const { shipping, address } = postalForm();
    stop = autofill(document, { fetch: fakeFetch as unknown as typeof fetch, delay: 0 });
    type(shipping, "0000000");
    await vi.waitFor(() => expect(fakeFetch).toHaveBeenCalledTimes(1));
    expect(document.querySelector("[role=option]")).toBeNull();
    type(address, "手入力");
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
    key(field("company"), "ArrowDown");
    key(field("company"), "Enter");
    await vi.waitFor(() => expect(field("postal-code").value).toBe("471-0001"));
    expect(shipping.value).toBe("0000000");
    expect(address.value).toBe("手入力");
  });

  it("groups a single autocomplete edit, ending the session at blur, selection or clear", async () => {
    start();
    const input = field("address");
    const session = async (i: number) => {
      await vi.waitFor(() => expect(fakeFetch.mock.calls.length).toBe(i + 1));
      return new URL(fakeFetch.mock.calls[i][0]).searchParams.get("session");
    };
    type(input, "東");
    const first = await session(0);
    expect(first).toMatch(/^[a-z0-9_-]{8,64}$/i);
    type(input, "東京");
    expect(await session(1)).toBe(first);
    input.blur();
    type(input, "東京");
    const second = await session(2);
    expect(second).not.toBe(first);
    key(input, "ArrowDown");
    key(input, "Enter");
    await vi.waitFor(() => expect(field("postal-code").value).toBe("102-0094"));
    type(input, "東京");
    const third = await session(3);
    expect(third).not.toBe(second);
    type(input, "");
    type(input, "東");
    expect(await session(4)).not.toBe(third);
  });

  it("drops the previous identifiers on edit but keeps a manually changed address", async () => {
    start();
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
    key(field("company"), "ArrowDown");
    key(field("company"), "Enter");
    await vi.waitFor(() => expect(field("invoice-number").value).toBe("T1000000000001"));
    type(field("address"), "手入力");
    type(field("company"), "別会社");
    expect(field("corporate-number").value).toBe("");
    expect(field("invoice-number").value).toBe("");
    expect(field("postal-code").value).toBe("");
    expect(field("address").value).toBe("手入力");
  });

  it.each(["closed", undefined])("never retains an earlier identifier after a company with status %s is selected", async (status) => {
    document.body.innerHTML = FORM;
    const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
      String(url).includes("/reverse") ? Response.json({ ...ANSWERS["/v1/reverse"] as object, status }) : fakeFetch(String(url)));
    stop = autofill(document, { fetch, delay: 0 });
    field("corporate-number").value = "old";
    field("invoice-number").value = "old";
    type(field("company"), "見本");
    await vi.waitFor(() => expect(document.querySelector("[role=option]")).not.toBeNull());
    key(field("company"), "ArrowDown");
    key(field("company"), "Enter");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 10));
    expect(field("corporate-number").value).toBe("");
    expect(field("invoice-number").value).toBe("");
  });
});
