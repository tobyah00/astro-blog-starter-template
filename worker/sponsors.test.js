import assert from "node:assert/strict";
import test from "node:test";
import { intro, sponsorRowHtml, sponsorsFrom, sponsorsHtml, webAddress } from "./sponsors.js";

const LOGO = "https://firebasestorage.googleapis.com/v0/b/x/o/l.png?alt=media&token=1";
const data = {
  sponsors: [
    { id: "1", name: "Silver <Co>", type: "general", sponsorLevel: "SILVER", logo: "sc", logoUrl: LOGO, websiteUrl: "javascript:alert(1)" },
    { id: "2", name: "Gold Co", type: "general", sponsorLevel: "GOLD", logo: "GC", logoUrl: LOGO, websiteUrl: "gold.example", description: "Tools" },
    { id: "3", name: "Backer", type: "artist", sponsorLevel: "GOLD", logo: "B", logoUrl: "https://elsewhere.example/x.png", associatedEntityId: "a_1" },
    { id: "4", name: "Hidden Backer", type: "artist", sponsorLevel: "BRONZE", logo: "HB", associatedEntityId: "a_2" },
  ],
  artists: [
    { id: "a_1", name: "The Act", status: "Active" },
    { id: "a_2", name: "Gone", status: "Suspended", isSponsor: true, sponsorLevel: "PLATINUM" },
  ],
  venues: [
    { id: "v_1", name: "The Room", approvalStatus: "Active", isSponsor: true, sponsorLevel: "PLATINUM", sponsorLogoUrl: LOGO, website: "https://room.example" },
    { id: "v_2", name: "Plain Room", approvalStatus: "Active", isSponsor: false },
  ],
};

test("lists public sponsors, highest level first", () => {
  const all = sponsorsFrom(data);
  assert.deepEqual(all.map((s) => s.name), ["The Room", "Backer", "Gold Co", "Silver <Co>", "Hidden Backer"]);
  const [room, backer, , , hidden] = all;
  assert.equal(room.page, "https://app.livemusiclocal.com/venue/v_1");
  assert.equal(room.initials, "TR");
  assert.equal(backer.page, "https://app.livemusiclocal.com/band/a_1");
  assert.equal(backer.pageLabel, "Sponsoring The Act");
  // A hidden page is never named or linked.
  assert.equal(hidden.page + hidden.pageLabel, "");
});

test("logos are for Platinum and Gold, and only from the app's storage", () => {
  const logos = Object.fromEntries(sponsorsFrom(data).map((s) => [s.name, s.logo]));
  assert.equal(logos["Gold Co"], LOGO);
  assert.equal(logos["Silver <Co>"], "");
  assert.equal(logos.Backer, "");
  assert.equal(logos["The Room"], LOGO);
});

test("writes each group safely, with marked links", () => {
  const html = sponsorsHtml(sponsorsFrom(data));
  assert.ok(html.indexOf("Platform sponsors") < html.indexOf("Venue sponsors"));
  assert.ok(html.indexOf("Venue sponsors") < html.indexOf("Artist sponsors"));
  assert.ok(html.includes("Silver &#60;Co&#62;"));
  assert.ok(html.includes('href="https://gold.example/" rel="sponsored noopener"'));
  assert.ok(!html.includes("javascript:"));
  assert.ok(!html.includes("Gone"));
  assert.equal(sponsorsHtml([]), null);
});

test("accepts web addresses only", () => {
  assert.equal(webAddress("www.example.com"), "https://www.example.com/");
  assert.equal(webAddress("http://example.com/a?b=1"), "http://example.com/a?b=1");
  for (const bad of ["", null, "TBD", "data:text/html,x", "javascript:alert(1)", "https://"]) assert.equal(webAddress(bad), "");
});

test("long descriptions are cut to a short intro", () => {
  assert.equal(intro("Short.\n\nAnd sweet."), "Short. And sweet.");
  assert.equal(intro(`${"a".repeat(150)}. ${"b ".repeat(200)}`), `${"a".repeat(150)}.`);
  const cut = intro("word ".repeat(100));
  assert.ok(cut.length <= 241 && cut.endsWith("word…"));
  assert.equal(intro(undefined), "");
});

test("the home page row shows only sponsors with a logo", () => {
  const html = sponsorRowHtml(sponsorsFrom(data));
  assert.equal(html.match(/<li>/g).length, 2);
  assert.ok(html.includes('alt="The Room"') && html.includes('alt="Gold Co"'));
  assert.ok(html.includes('href="https://gold.example/" rel="sponsored noopener"'));
  assert.equal(sponsorRowHtml([]), null);
});
