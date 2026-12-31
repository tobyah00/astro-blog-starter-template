/**
 * Works out who sponsors LiveMusicLocal from the app's public records, and
 * writes them as HTML. It shows what the app's SPONSORS tab shows. No
 * Cloudflare APIs here, so it can be tested with plain Node.
 */
import { APP, escapeHtml, hasPage, query } from "./shows.js";

const LEVELS = ["PLATINUM", "GOLD", "SILVER", "BRONZE"];
/** The levels whose logo is shown. The others show their initials. */
const LOGO_LEVELS = ["PLATINUM", "GOLD"];
const LOGO_HOST = "https://firebasestorage.googleapis.com/";
const MAX_ABOUT = 240;
const GROUPS = [
  { type: "general", title: "Platform sponsors" },
  { type: "venue", title: "Venue sponsors" },
  { type: "artist", title: "Artist sponsors" },
];

const text = (v) => (typeof v === "string" ? v.trim() : "");

/** The start of a description, on one line. Band bios can run to a page. */
export function intro(about) {
  const line = text(about).replace(/\s+/g, " ");
  if (line.length <= MAX_ABOUT) return line;
  const start = line.slice(0, MAX_ABOUT);
  // Ends after a whole sentence when that keeps a fair amount of it.
  const sentence = start.search(/[.!?][^.!?]*$/);
  return sentence > MAX_ABOUT / 2
    ? start.slice(0, sentence + 1)
    : `${start.slice(0, start.lastIndexOf(" ")).replace(/[,;:\s]+$/, "")}…`;
}

/** A full web address from what was typed, or "" when it isn't one. */
export function webAddress(typed) {
  const link = text(typed);
  if (!link) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

/** The logo to show, or "" when the level or the link doesn't allow it. */
const logoOf = (level, url) => (LOGO_LEVELS.includes(level) && text(url).startsWith(LOGO_HOST) ? text(url) : "");

const initialsOf = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();

const pageOf = (type, id) => (hasPage(id) ? `${APP}/${type === "artist" ? "band" : "venue"}/${id}` : "");

/**
 * Every sponsor fans may see, highest level first, then by name: the ones
 * added by hand, plus artists and venues marked as sponsors. Pending and
 * suspended pages are left out, and never linked.
 */
export function sponsorsFrom({ sponsors, artists, venues }) {
  const live = {
    artist: new Map(artists.filter((a) => (a.status || "Active") === "Active").map((a) => [a.id, a])),
    venue: new Map(venues.filter((v) => (v.approvalStatus || "Active") === "Active").map((v) => [v.id, v])),
  };
  const level = (s) => (LEVELS.includes(s.sponsorLevel) ? s.sponsorLevel : "BRONZE");
  const listed = sponsors.map((s) => {
    const backed = live[s.type] && live[s.type].get(s.associatedEntityId);
    return {
      name: text(s.name),
      type: live[s.type] ? s.type : "general",
      level: level(s),
      about: intro(s.description),
      website: webAddress(s.websiteUrl),
      initials: text(s.logo).toUpperCase(),
      logo: logoOf(level(s), s.logoUrl),
      page: backed ? pageOf(s.type, backed.id) : "",
      pageLabel: backed ? `Sponsoring ${text(backed.name)}` : "",
    };
  });
  const profiles = ["artist", "venue"].flatMap((type) =>
    [...live[type].values()].filter((p) => p.isSponsor === true).map((p) => ({
      name: text(p.name),
      type,
      level: level(p),
      about: intro(type === "artist" ? p.bio : p.description),
      website: webAddress(type === "artist" ? p.websiteUrl : p.website),
      initials: initialsOf(text(p.name)),
      logo: logoOf(level(p), p.sponsorLogoUrl),
      page: pageOf(type, p.id),
      pageLabel: type === "artist" ? "See their shows" : "See shows here",
    })));
  return [...listed, ...profiles]
    .filter((s) => s.name)
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.name.localeCompare(b.name));
}

function sponsorHtml(s) {
  const mark = s.logo
    ? `<span class="sponsor-logo"><img src="${escapeHtml(s.logo)}" alt="" loading="lazy" decoding="async"></span>`
    : `<span class="sponsor-initials" aria-hidden="true">${escapeHtml(s.initials)}</span>`;
  // "sponsored" tells Google these links come from a sponsorship.
  const links = [
    s.website && `<a href="${escapeHtml(s.website)}" rel="sponsored noopener">Visit website` +
      `<span class="sr-only"> of ${escapeHtml(s.name)}</span></a>`,
    s.page && `<a href="${escapeHtml(s.page)}">${escapeHtml(s.pageLabel)}</a>`,
  ].filter(Boolean).join("");
  return `<li class="sponsor sponsor-${s.level.toLowerCase()}">${mark}<div>` +
    `<h3>${escapeHtml(s.name)}</h3>` +
    `<p class="sponsor-level">${s.level[0]}${s.level.slice(1).toLowerCase()} sponsor</p>` +
    (s.about ? `<p class="sponsor-about">${escapeHtml(s.about)}</p>` : "") +
    (links ? `<p class="sponsor-links">${links}</p>` : "") +
    "</div></li>";
}

/** The sponsors in their groups, or null when there are none. */
export function sponsorsHtml(sponsors) {
  if (!sponsors.length) return null;
  return GROUPS.map(({ type, title }) => {
    const group = sponsors.filter((s) => s.type === type);
    if (!group.length) return "";
    return `<section class="sponsor-group"><h2>${title}</h2>` +
      `<ul>${group.map(sponsorHtml).join("")}</ul></section>`;
  }).join("");
}

/** The logos in one row for the home page, or null when nobody has one. */
export function sponsorRowHtml(sponsors) {
  const items = sponsors.filter((s) => s.logo).map((s) => {
    const image = `<img src="${escapeHtml(s.logo)}" alt="${escapeHtml(s.name)}" loading="lazy" decoding="async">`;
    const link = s.website
      ? `<a href="${escapeHtml(s.website)}" rel="sponsored noopener" class="sponsor-logo">${image}</a>`
      : `<a href="/sponsors/" class="sponsor-logo">${image}</a>`;
    return `<li>${link}</li>`;
  });
  return items.length ? `<ul class="sponsor-row">${items.join("")}</ul>` : null;
}

/** Reads the sponsors the way a signed-out visitor would, with no key. */
export async function loadSponsors() {
  const [sponsors, artists, venues] = await Promise.all([
    query("sponsors", ["name", "type", "description", "websiteUrl", "logo", "logoUrl", "sponsorLevel", "associatedEntityId"]),
    query("artists", ["name", "status", "isSponsor", "sponsorLevel", "sponsorLogoUrl", "bio", "websiteUrl"]),
    query("venues", ["name", "approvalStatus", "isSponsor", "sponsorLevel", "sponsorLogoUrl", "description", "socialLinks.website"]),
  ]);
  return sponsorsFrom({
    sponsors,
    artists,
    venues: venues.map((v) => ({ ...v, website: v.socialLinks?.fields?.website?.stringValue })),
  });
}
