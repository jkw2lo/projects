#!/usr/bin/env node
// Makes the public copy of Trip Planner (trip-planner/index.html) from the built app in
// its own, private repo, where it is still called Trip Board V2. Run it again whenever that changes:
//
//   node tools/trip-planner.mjs ["path/to/Trip Board V2.html"]
//
// The app is copied as it is, with its name changed to Trip Planner. Two things are added: tools/demo-welcome.js, and the setup
// below, so a visitor from the portfolio can see the demo (see DEMO.md). Claude and voting
// only work in the copy inside Claude; without it the app uses its built-in planner.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const from = process.argv[2] || new URL("../../trip_planner_v2/Trip Board V2.html", import.meta.url);
const to = new URL("../trip-planner/index.html", import.meta.url);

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
        text: "Move anything you like. To choose from ready-made itineraries, go to All trips and plan a new one. Delete the sample from the bar at the top." },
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
const head = html.indexOf("</head>");
html = html.slice(0, head) + '<script src="../tools/demo-welcome.js"></script>\n' + html.slice(head);
html = once(html, "</script>", SETUP);
for (const [was, now] of [
  ["<title>Trip Board V2</title>", "<title>Trip Planner</title>"],
  ['<span class="dot"></span><span>Trip Board</span>', '<span class="dot"></span><span>Trip Planner</span>'],
  ['<footer class="pfoot">Trip Board ·', '<footer class="pfoot">Trip Planner ·'],
]) {
  if (!html.includes(was)) throw new Error(`Couldn't find ${was} in the app, so its name can't be changed`);
  html = html.replace(was, now);
}
mkdirSync(new URL(".", to), { recursive: true });
writeFileSync(to, html);
console.log(`trip-planner/index.html: ${Math.round(html.length / 1024)} KB`);
