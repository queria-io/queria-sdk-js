// Shared by the examples: the API key from ?key= in the page's URL, and a fetch that throws the API's error message
export const key = new URLSearchParams(location.search).get("key") ?? "qa_YOUR_KEY";

export async function call(origin, path, params = {}, body) {
  const url = new URL(path, origin);
  for (const [k, v] of Object.entries(params)) if (v !== "" && v !== undefined) url.searchParams.set(k, v);
  url.searchParams.set("key", key);
  const res = await fetch(url, body === undefined ? undefined : {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? String(res.status));
  return json;
}

export const $ = (id) => document.getElementById(id);
export const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });

/** Runs fn and shows its error in #error */
export const guard = (fn) => async (...args) => {
  $("error").textContent = "";
  try {
    await fn(...args);
  } catch (e) {
    $("error").textContent = e.message;
  }
};
