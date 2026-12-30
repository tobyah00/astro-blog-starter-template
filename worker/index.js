/**
 * Puts the current shows into the home page and city pages as they're opened,
 * so visitors and Google see them without a rebuild. Every other page is
 * served as a plain file and never reaches this.
 *
 * If the listings can't be read, the page is sent as built, with its link to
 * the app.
 */
import cities from "../src/cities.json";
import { loadListings, showsHtml, venuesHtml } from "./shows.js";

const CACHE_KEY = "https://livemusiclocal.com/_listings/v1";
const CACHE_SECONDS = 300;
const HOME_SHOWS = 8;
const cityNames = Object.fromEntries(cities.map((c) => [c.slug, c.name]));

async function currentListings(ctx) {
  const cached = await caches.default.match(CACHE_KEY);
  if (cached) return cached.json();
  const listings = await loadListings();
  ctx.waitUntil(caches.default.put(CACHE_KEY, new Response(JSON.stringify(listings), {
    headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SECONDS}` },
  })));
  return listings;
}

/** Replaces the element's contents, unless there's nothing to show. */
const fillWith = (html) => ({
  element(el) {
    const content = html(el);
    if (content) el.setInnerContent(content, { html: true });
  },
});

export default {
  async fetch(request, env, ctx) {
    // Asked for in full: a "not changed" answer would only be about the file.
    const headers = new Headers(request.headers);
    headers.delete("If-None-Match");
    headers.delete("If-Modified-Since");
    const page = await env.ASSETS.fetch(new Request(request, { headers }));
    const isPage = (page.headers.get("Content-Type") || "").includes("text/html");
    if (page.status !== 200 || !isPage || request.method !== "GET") return page;

    let listings;
    try {
      listings = await currentListings(ctx);
    } catch (e) {
      console.warn("Listings unavailable:", e.message);
      return page;
    }
    const { shows, venues } = listings;
    const filled = new HTMLRewriter()
      .on("[data-shows]", fillWith((el) => {
        const city = el.getAttribute("data-shows");
        return city === "all"
          ? showsHtml(shows.filter((s) => cityNames[s.city]).slice(0, HOME_SHOWS), cityNames)
          : showsHtml(shows.filter((s) => s.city === city));
      }))
      .on("[data-venues]", fillWith((el) =>
        venuesHtml(venues.filter((v) => v.city === el.getAttribute("data-venues")))))
      .transform(page);
    const response = new Response(filled.body, filled);
    response.headers.delete("ETag");
    response.headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}`);
    return response;
  },
};
