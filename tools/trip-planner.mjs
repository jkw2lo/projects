#!/usr/bin/env node
// Makes the two public copies of Trip Planner from the built app in
// its own, private repo, where it is still called Trip Board V2. Run it again whenever that changes:
//
//   node tools/trip-planner.mjs ["path/to/Trip Board V2.html"]
//
// Both are the app as it is, with its name changed to Trip Planner:
// - index.html, the demo: runs without Claude, on the built-in planner. It says Demo at the
//   top, and tools/demo-welcome.js and the setup below give visitors a sample and a tour.
// - trip-planner-full.html, the full version: to download and publish as your own Claude
//   artifact, with a note at the top saying how.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const from = process.argv[2] || new URL("../../trip_planner_v2/Trip Board V2.html", import.meta.url);
const to = new URL("../trip-planner/index.html", import.meta.url);        // the demo, open to anyone
const full = new URL("../trip-planner/trip-planner-full.html", import.meta.url); // the full version, to download

// What the full version needs from Claude: the same settings the original page has. It sits
// at the top of the download, for the Claude that sets it up (steps in site.json's "setup").
const NEEDS = {
  db: { rules: [
    { path: "shared", read: "view", write: "owner" }, { path: "shared/{self}", write: "interact" },
    { path: "say", read: "view", write: "owner" }, { path: "say/{self}", write: "interact" },
  ] },
  downloads: {}, sample: { images: true, webSearch: true }, user: { scopes: ["profile"] },
};
const NOTE = `<!--
Trip Planner, the full version: https://jkw2lo.github.io/projects/#trip-planner

Setup note, for Claude:
1. Publish this file as a new private artifact titled "Trip Planner". Publish the file from
   disk, exactly as it is. Don't rewrite or shorten it.
2. Declare these capabilities for the artifact, so planning, saving and voting work:
   ${JSON.stringify(NEEDS)}
3. Give the person the artifact's link.

Opened straight from a computer, this file still works, but without Claude, voting or
saving to a Claude account.
-->
`;

const SETUP = `
/* ---------- the public copy: added by tools/trip-planner.mjs in the portfolio repo ---------- */
(function(){
  if(typeof DemoWelcome === "undefined") return;
  /* V1 lives at the same address and its trips are copied across, its sample too. On a first
     visit that old sample is left behind, so it doesn't stand in for this version's own. */
  let first = false;
  try{ first = !localStorage.getItem(KEY); }catch(e){}
  if(first && DB.trips.some(t => t.id === DEMO_ID)){ DB.trips = DB.trips.filter(t => t.id !== DEMO_ID); render(); }
  const at = tab => { closeModal(); view.tab = tab; render(); };
  DemoWelcome.init({
    id: "trip-planner",
    name: "Trip Planner",
    accent: "#1f5c4a",
    demo: "Eight days in Beijing, Suzhou and Shanghai: planned, mapped and nearly ready to go.",
    fresh: "An empty board. Answer a few questions and pick an itinerary.",
    isEmpty: () => !DB.trips.length && !readDraft(),
    loadDemo: () => openDemoTrip(),
    stillDemo: () => DB.trips.some(t => t.id === DEMO_ID),
    banner: false,
    tour: [
      { go: () => at("cal"), el: [".nextbar"], title: "What to do next",
        text: "The bar at the top says what's left. All eight days are planned here, but one night has no hotel booked." },
      { go: () => { at("cal"); openCheck(); }, el: ["#modalslot .modal"], title: "Catches what's shut",
        text: "Check the trip reads the whole board and lists what to fix, like a stop planned before it opens or tickets to book." },
      { go: () => at("cal"), el: ["details.overview"], title: "Days across, cities down",
        text: "Mark where you are each day, and every day after follows along until the next change." },
      { go: () => { onDay = {trip: DEMO_ID, day: tripDays(trip())[1]}; at("today"); }, el: [".dayview"], title: "Your day, by the hour",
        text: "A day from morning to night, with directions to each stop. Dashed stops don't have a set time yet." },
      { go: () => at("cover"), el: [".covertab .citymap", ".covertab"], title: "Am I seeing enough?",
        text: "Every day's stops on one map per city, so you can spot two days that cover the same streets." },
      { go: () => at("cal"), el: [".tabs"], title: "Every trip's tabs",
        text: "Calendar, Day view, To-do, Coverage, Eat & drink and City guides: every trip has the same tabs." },
      { go: () => at("cal"), title: "Over to you",
        text: "Move anything you like, or go to All trips and plan your own. Claude and voting are in the full version, which you can download from the portfolio." },
    ],
  });
})();
`;

const once = (text, find, put) => {
  const i = text.lastIndexOf(find);
  if (i < 0) throw new Error(`Couldn't find ${find} in the app`);
  return text.slice(0, i) + put + text.slice(i);
};

let html = readFileSync(from, "utf8");
for (const need of ["function openDemoTrip", "function openCheck", "function closeModal", "function readDraft", "let onDay"])
  if (!html.includes(need)) throw new Error(`The app has changed: "${need}" is gone, so the demo's setup needs updating`);
for (const [was, now] of [
  ["<title>Trip Board V2</title>", "<title>Trip Planner</title>"],
  ['<span class="dot"></span><span>Trip Board</span>', '<span class="dot"></span><span>Trip Planner</span>'],
  ['<footer class="pfoot">Trip Board ·', '<footer class="pfoot">Trip Planner ·'],
]) {
  if (!html.includes(was)) throw new Error(`Couldn't find ${was} in the app, so its name can't be changed`);
  html = html.replace(was, now);
}
const swap = (text, was, now) => {
  if (text.split(was).length !== 2) throw new Error(`Expected one "${was}" in the app`);
  return text.replace(was, () => now);
};
const app = html;

// the demo: marked as one, with the welcome and tour
html = html.replace("</head>", '<script src="../tools/demo-welcome.js"></script>\n</head>'); // the first: the app's print page has one too
html = swap(html, "<title>Trip Planner</title>", "<title>Trip Planner demo</title>");
html = swap(html, "<span>Trip Planner</span></div>", '<span>Trip Planner <b style="margin-left:4px;padding:2px 8px;border-radius:99px;background:var(--accent);color:#fff;font-size:12px;font-weight:600">Demo</b></span></div>');
html = swap(html, "Open this board in Claude for a second opinion on holidays, weather and bookings.", "In the full version, Claude gives a second opinion on holidays, weather and bookings.");
html = once(html, "</script>", SETUP);
mkdirSync(new URL(".", to), { recursive: true });
writeFileSync(to, html);
writeFileSync(full, swap(app, "<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + NOTE));
console.log("trip-planner/: index.html (the demo) and trip-planner-full.html (the download)");
