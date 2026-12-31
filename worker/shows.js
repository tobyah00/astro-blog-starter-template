/**
 * Works out the upcoming shows and venues for each city from the app's public
 * listings, and writes them as HTML. No Cloudflare APIs here, so it can be
 * tested with plain Node.
 */
const DOCS = "https://firestore.googleapis.com/v1/projects/livemusiclocal/databases/livemusicdb/documents";
export const APP = "https://app.livemusiclocal.com";
const TIME_ZONE = "America/Chicago";

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const dayKey = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(date));

const dayLabel = (date) => new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE, weekday: "short", month: "short", day: "numeric",
}).format(new Date(date));

/** "midland-tx" from "621 W Wall St, Midland, TX 79701", or "". */
export function citySlug(address) {
  const m = /,\s*([^,\d]+),\s*(TX|Texas|[A-Z]{2})\.?(?:\s+\d{5}(?:-\d{4})?)?(?:,\s*(?:USA|US|United States))?$/i
    .exec(String(address || "").trim());
  if (!m) return "";
  const state = /^texas$/i.test(m[2]) ? "tx" : m[2];
  return `${m[1].trim()}-${state}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** The time inside labels such as "PRIME TIME (9PM - 1AM)". */
const timeOf = (slot) => (/\(([^)]*\d[^)]*)\)/.exec(slot || "") || [null, slot || ""])[1].trim();

function priceOf(show) {
  const price = String(show.price || "").trim();
  if (show.status === "Sold Out") return "Sold out";
  return !price || /^tbd$/i.test(price) ? "" : /^free$/i.test(price) ? "Free" : price;
}

export const hasPage = (id) => /^[av]_[A-Za-z0-9_-]+$/.test(id || "");

/**
 * The upcoming shows and the venues fans may see, each with its city. Offers
 * still being agreed and pending or suspended pages are left out.
 */
export function listingsFrom({ artists, venues, bookings }, now) {
  const isActive = (p, key) => (p[key] || "Active") === "Active";
  const artistById = new Map(artists.map((a) => [a.id, a]));
  const venueById = new Map(venues.map((v) => [v.id, v]));
  const today = dayKey(now);
  const shows = bookings
    .filter((b) => ["Confirmed", "Sold Out"].includes(b.status) && b.date && dayKey(b.date) >= today)
    .filter((b) => isActive(artistById.get(b.artistId) || {}, "status") &&
      isActive(venueById.get(b.venueId) || {}, "approvalStatus"))
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map((b) => {
      const venue = venueById.get(b.venueId) || {};
      return {
        id: b.id,
        date: b.date,
        act: (artistById.get(b.artistId) || {}).name || b.artistName || "Live music",
        venue: venue.name || b.venueName || "",
        city: citySlug(venue.location) || citySlug(b.location),
        time: timeOf(b.timeSlot),
        price: priceOf(b),
      };
    });
  return {
    shows,
    venues: venues
      .filter((v) => v.name && isActive(v, "approvalStatus") && hasPage(v.id))
      .map((v) => ({ id: v.id, name: v.name, city: citySlug(v.location) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** The shows as a list, or null when there are none. `cityNames` adds towns. */
export function showsHtml(shows, cityNames = null) {
  if (!shows.length) return null;
  const items = shows.map((s) => {
    const city = cityNames && cityNames[s.city];
    const place = [s.venue, city].filter(Boolean).join(", ");
    const more = [s.time, s.price].filter(Boolean).join(" · ");
    return `<li><a href="${APP}/show/${encodeURIComponent(s.id)}">` +
      `<span class="show-day">${escapeHtml(dayLabel(s.date))}</span>` +
      `<span class="show-what"><strong>${escapeHtml(s.act)}</strong> ` +
      `<span class="show-where">${escapeHtml(place)}</span></span> ` +
      `<span class="show-more">${escapeHtml(more)}</span></a></li>`;
  });
  return `<ul class="show-list">${items.join("")}</ul>`;
}

/** The venues as links to their pages, or null when there are none. */
export function venuesHtml(venues) {
  if (!venues.length) return null;
  const items = venues.map((v) => `<li><a href="${APP}/venue/${v.id}">${escapeHtml(v.name)}</a></li>`);
  return `<ul class="venue-list">${items.join("")}</ul>`;
}

function plainFields(doc) {
  const plain = (v) => Object.values(v)[0];
  const fields = Object.entries(doc.fields || {}).map(([k, v]) => [k, plain(v)]);
  return { ...Object.fromEntries(fields), id: doc.name.split("/").pop() };
}

export async function query(collectionId, fields, extra = {}) {
  const r = await fetch(`${DOCS}:runQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId }],
      select: { fields: fields.map((fieldPath) => ({ fieldPath })) },
      limit: 1000,
      ...extra,
    } }),
    signal: AbortSignal.timeout(3000),
  });
  if (!r.ok) throw new Error(`Listings answered ${r.status}`);
  return (await r.json()).filter((row) => row.document).map((row) => plainFields(row.document));
}

/** Reads the listings the way a signed-out visitor would, with no key. */
export async function loadListings(now = new Date()) {
  const from = new Date(now.getTime() - 36 * 3600 * 1000).toISOString();
  const [artists, venues, bookings] = await Promise.all([
    query("artists", ["name", "status"]),
    query("venues", ["name", "location", "approvalStatus"]),
    query("bookings",
      ["date", "timeSlot", "price", "status", "artistId", "artistName", "venueId", "venueName", "location"], {
        where: { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: from } } },
        orderBy: [{ field: { fieldPath: "date" } }],
      }),
  ]);
  return listingsFrom({ artists, venues, bookings }, now);
}
