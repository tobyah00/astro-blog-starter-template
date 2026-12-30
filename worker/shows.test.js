import assert from "node:assert/strict";
import test from "node:test";
import { citySlug, listingsFrom, showsHtml, venuesHtml } from "./shows.js";

const now = new Date("2026-12-30T18:00:00Z");
const data = {
  artists: [{ id: "a_1", name: "The <Act>", status: "Active" }, { id: "a_2", name: "Hidden", status: "Suspended" }],
  venues: [
    { id: "v_1", name: "The Room", location: "1 Main St, Midland, TX 79701", approvalStatus: "Active" },
    { id: "v_2", name: "Not Yet", location: "2 Main St, Odessa, TX 79761", approvalStatus: "Pending" },
  ],
  bookings: [
    { id: "late", date: "2027-01-15T06:00:00Z", status: "Sold Out", artistId: "manual", artistName: "Guest", venueId: "v_1", timeSlot: "9:00 PM", price: "$10" },
    { id: "b_1", date: "2027-01-01T06:00:00Z", status: "Confirmed", artistId: "a_1", artistName: "Old", venueId: "v_1", timeSlot: "PRIME TIME (9PM - 1AM)", price: "TBD" },
    { id: "offer", date: "2027-01-02T06:00:00Z", status: "Negotiation", artistId: "a_1", venueId: "v_1" },
    { id: "hiddenAct", date: "2027-01-02T06:00:00Z", status: "Confirmed", artistId: "a_2", venueId: "v_1" },
    { id: "hiddenVenue", date: "2027-01-02T06:00:00Z", status: "Confirmed", artistId: "a_1", venueId: "v_2" },
    { id: "past", date: "2026-12-29T06:00:00Z", status: "Confirmed", artistId: "a_1", venueId: "v_1" },
    { id: "today", date: "2026-12-30T06:00:00Z", status: "Confirmed", artistId: "a_1", venueId: "v_1", price: "FREE" },
  ],
};

test("finds the city in an address", () => {
  assert.equal(citySlug("621 W Wall St, Midland, TX 79701"), "midland-tx");
  assert.equal(citySlug("1101 E 87th St, Ste 310, Odessa, Texas 79765, USA"), "odessa-tx");
  assert.equal(citySlug("1 Main St, Big Spring, TX"), "big-spring-tx");
  assert.equal(citySlug("Midland"), "");
  assert.equal(citySlug(undefined), "");
});

test("lists only public, upcoming shows, soonest first", () => {
  const { shows, venues } = listingsFrom(data, now);
  assert.deepEqual(shows.map((s) => s.id), ["today", "b_1", "late"]);
  assert.ok(shows.every((s) => s.city === "midland-tx"));
  assert.deepEqual(venues.map((v) => v.name), ["The Room"]);
});

test("writes each show with its page, and never an unknown price", () => {
  const { shows } = listingsFrom(data, now);
  const html = showsHtml(shows, { "midland-tx": "Midland" });
  assert.ok(html.includes('href="https://app.livemusiclocal.com/show/b_1"'));
  assert.ok(html.includes("Fri, Jan 1"));
  assert.ok(html.includes("The &#60;Act&#62;"));
  assert.ok(html.includes("The Room, Midland"));
  assert.ok(html.includes("9PM - 1AM</span>"));
  assert.ok(html.includes("9:00 PM · Sold out"));
  assert.ok(html.includes("Free"));
  assert.ok(!html.includes("TBD"));
});

test("nothing to list leaves the page's own text", () => {
  assert.equal(showsHtml([]), null);
  assert.equal(venuesHtml([]), null);
});
