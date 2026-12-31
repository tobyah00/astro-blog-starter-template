/**
 * Puts the current shows into the home page and city pages, and the current
 * sponsors into the home and sponsors pages, as they're opened, so visitors and Google
 * see them without a rebuild. Every other page is served as a plain file and
 * never reaches this.
 *
 * If the app's records can't be read, the page is sent as built, with its link to
 * the app.
 */
import cities from "../src/cities.json";
import { loadListings, showsHtml, venuesHtml } from "./shows.js";
import { loadSponsors, sponsorRowHtml, sponsorsHtml } from "./sponsors.js";

const CACHE_PREFIX = "https://livemusiclocal.com";
const CACHE_SECONDS = 300;
const HOME_SHOWS = 8;
const cityNames = Object.fromEntries(cities.map((c) => [c.slug, c.name]));

/** What [load] returns, kept under [name] for a few minutes. */
async function current(ctx, name, load) {
  const key = `${CACHE_PREFIX}/${name}/v1`;
  const cached = await caches.default.match(key);
  if (cached) return cached.json();
  const loaded = await load();
  ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(loaded), {
    headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SECONDS}` },
  })));
  return loaded;
}

/** What [read] returns, or null when the app can't be read. */
async function attempt(read) {
  try {
    return await read();
  } catch (e) {
    console.warn("The app's records are unavailable:", e.message);
    return null;
  }
}

/** Replaces the element's contents, unless there's nothing to show. */
const fillWith = (html) => ({
  element(el) {
    const content = html(el);
    if (content) el.setInnerContent(content, { html: true });
  },
});

function addShows(rewriter, { shows, venues }) {
  rewriter
    .on("[data-shows]", fillWith((el) => {
      const city = el.getAttribute("data-shows");
      return city === "all"
        ? showsHtml(shows.filter((s) => cityNames[s.city]).slice(0, HOME_SHOWS), cityNames)
        : showsHtml(shows.filter((s) => s.city === city));
    }))
    .on("[data-venues]", fillWith((el) =>
      venuesHtml(venues.filter((v) => v.city === el.getAttribute("data-venues")))));
}

export default {
  async fetch(request, env, ctx) {
    // Asked for in full: a "not changed" answer would only be about the file.
    const headers = new Headers(request.headers);
    headers.delete("If-None-Match");
    headers.delete("If-Modified-Since");
    const page = await env.ASSETS.fetch(new Request(request, { headers }));
    const isPage = (page.headers.get("Content-Type") || "").includes("text/html");
    if (page.status !== 200 || !isPage || request.method !== "GET") return page;

    const { pathname } = new URL(request.url);
    const wantsSponsors = pathname === "/" || pathname.startsWith("/sponsors");
    const wantsShows = !pathname.startsWith("/sponsors");
    const rewriter = new HTMLRewriter();
    // Read separately, so a problem with one never hides the other.
    const [showsRead, sponsorsRead] = await Promise.all([
      wantsShows && attempt(() => current(ctx, "_listings", loadListings)),
      wantsSponsors && attempt(() => current(ctx, "_sponsors", loadSponsors)),
    ]);
    if (!showsRead && !sponsorsRead) return page;
    if (showsRead) addShows(rewriter, showsRead);
    if (sponsorsRead) {
      rewriter
        .on("[data-sponsors]", fillWith(() => sponsorsHtml(sponsorsRead)))
        .on("[data-sponsor-row]", fillWith(() => sponsorRowHtml(sponsorsRead)));
    }
    const filled = rewriter.transform(page);
    const response = new Response(filled.body, filled);
    response.headers.delete("ETag");
    response.headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}`);
    return response;
  },
};
