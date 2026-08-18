/**
 * fetch() wrapper that fails clearly when the server returns HTML instead of JSON
 * (e.g. the Day 3 API occupying port 3000).
 */
export async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const contentType = res.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    const err = new Error(
      "Wrong API on port 3000. Start the Day 4 server (npm run dev in week-9-day-4-assignment)."
    );
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  return { res, json };
}
