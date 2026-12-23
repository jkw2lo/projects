#!/usr/bin/env node
// Writes the site out as plain text, for anything that reads pages without running
// JavaScript (search engines, AI assistants, link readers): they'd otherwise see none of
// the projects, since site.js draws the whole page.
//
//   index.html   a short version, between the "plain" comments inside <main>. site.js
//                replaces it as it starts and site.css hides it until then, so visitors
//                only see it with JavaScript off.
//   llms.txt     the long version: every project in full, then the resume
//
//   node tools/plain-text.mjs
//
// Everything comes from the same files the site uses: site.json, pages.json, resume.json
// and each project's overview (from the live site, or local/<repo>/). The "Plain text"
// workflow runs this when those change, and every morning for the overviews. The email
// address is left out on purpose: in the page's source, it's what spam bots look for.

import { readFileSync, writeFileSync } from "node:fs";

const HOME = "https://jkw2lo.github.io/projects/";
const at = (p) => new URL("../" + p, import.meta.url);
const read = (p) => readFileSync(at(p), "utf8");
const site = JSON.parse(read("site.json"));
const pages = JSON.parse(read("pages.json"));
const resume = JSON.parse(read("resume.json"));

const text = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const list = (v) => (Array.isArray(v) ? v : []);
// a sentence: ends in a full stop unless it already ends in something
const dot = (s) => (s && !/[.!?…:]$/.test(s) ? s + "." : s);
const slugify = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// A project's overview must load: writing the page without it would quietly drop the project.
async function overview(entry) {
  if (entry.local || entry.app) return JSON.parse(read(`local/${entry.repo}/overview.json`));
  const url = `https://jkw2lo.github.io/${entry.repo}/overview/overview.json`;
  for (let tries = 3; ; tries--) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) {
      if (tries <= 1) throw new Error(`couldn't read ${url} (${e.message})`);
      await new Promise((res) => setTimeout(res, 2000));
    }
  }
}

const groups = Object.fromEntries(list(site.groups).map((g) => [g.id, g.label]));
const all = await Promise.all(site.projects.map(async (entry) => {
  const d = await overview(entry), page = pages[entry.repo] || {}, name = text(d.name) || entry.repo;
  return {
    repo: entry.repo, name, group: groups[entry.group] || "", local: text(entry.local), openNote: text(entry.openNote), open: text(entry.open),
    tagline: text(d.tagline), pitch: text(d.pitch),
    why: text(d.problem) || text(d.problem && d.problem.headline),
    stats: list(d.stats).map((s) => `${text(s.value)} ${text(s.label)}`),
    features: (list(page.features).length ? page.features : list(d.features)).slice(0, 6)
      .map((f) => ({ title: text(f.title), text: text(f.text), details: list(f.details).map(text) })),
    notes: [page.notes, page.steps].filter(Boolean), nerdy: page.nerdy, ai: text(page.ai),
    earlier: page.earlier && page.earlier.repo, app: entry.app || (entry.local ? "" : `https://jkw2lo.github.io/${entry.repo}/`),
    source: typeof entry.source === "string" ? entry.source : entry.local && entry.source !== true ? "" : `https://github.com/jkw2lo/${entry.repo}`,
    page: HOME + "#" + slugify(name)
  };
}));

// the order the site shows them in: the featured ones, then the ones picked to come first
const named = (repos) => list(repos).map((r) => all.find((p) => p.repo === r)).filter(Boolean);
const featured = named(site.featured);
// an earlier version of another project ("earlier" in pages.json) goes right after the newer one
const newer = (p) => all.find((q) => q.earlier === p.repo && q !== p);
for (const p of all) if (newer(p)) p.versionOf = newer(p).name;
const rest = [...new Set([...named(site.showFirst), ...all])].filter((p) => !featured.includes(p) && !p.versionOf);
for (const p of all.filter((p) => p.versionOf)) {
  const i = rest.indexOf(newer(p));
  rest.splice(i < 0 ? rest.length : i + 1, 0, p);
}
const usesAi = [...featured, ...rest].filter((p) => p.ai);

const headline = text(site.headline).replace(/\*/g, "");
const links = list(resume.links).filter((l) => l.label && l.url);
const who = `Designed and built by ${resume.name}, ${text(resume.title).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}.`;

// ---------- index.html ----------
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const a = (url, label) => `<a href="${esc(url)}">${esc(label)}</a>`;

function htmlProject(p) {
  const urls = [p.app && a(p.app, p.open || "Open the app"), p.source && a(p.source, "Source")].filter(Boolean).join(" · ");
  return [
    `<article><h3>${esc(p.name)}</h3>`,
    `<p><b>${esc(dot(p.tagline))}</b> ${esc(p.pitch)}</p>`,
    p.versionOf && `<p>The earlier version of ${esc(p.versionOf)}.</p>`,
    p.why && `<p>Why it exists: ${esc(p.why)}</p>`,
    p.features.length && `<ul>${p.features.map((f) => `<li>${esc(dot(f.title))} ${esc(f.text)}</li>`).join("")}</ul>`,
    p.ai && `<p>How it uses AI: ${esc(p.ai)}</p>`,
    p.nerdy && `<p>How it's built: ${esc(text(p.nerdy.text))}</p>`,
    `<p>${urls || esc(p.local)}</p></article>`
  ].filter(Boolean).join("\n");
}

const html = [
  '<div class="wrap plain">',
  `<h1>${esc(headline)}</h1>`,
  `<p>${esc(text(site.intro))}</p>`,
  `<p>${esc(who)} ${[a("resume.pdf", "Resume (PDF)"), ...links.map((l) => a(l.url, l.label)), a(site.github, "GitHub"), a("llms.txt", "Everything here as plain text")].join(" · ")}</p>`,
  `<h2>Projects that use AI</h2>\n<ul>${usesAi.map((p) => `<li><b>${esc(p.name)}:</b> ${esc(p.ai)}</li>`).join("\n")}</ul>`,
  "<h2>Featured projects</h2>", ...featured.map(htmlProject),
  "<h2>More projects</h2>", ...rest.map(htmlProject),
  "</div>"
].join("\n");

const START = "<!-- plain: made by tools/plain-text.mjs, don't edit by hand -->", END = "<!-- /plain -->";
const index = read("index.html"), from = index.indexOf(START), to = index.indexOf(END);
if (from < 0 || to < from) throw new Error("index.html is missing its plain-text comments");

// ---------- llms.txt ----------
function mdProject(p) {
  const out = [`### ${p.name}`, "", `${dot(p.tagline)} ${p.pitch}`, ""];
  if (p.versionOf) out.push(`- The earlier version of ${p.versionOf}`);
  if (p.why) out.push(`- Why it exists: ${p.why}`);
  if (p.group) out.push(`- Area: ${p.group}`);
  if (p.ai) out.push(`- How it uses AI: ${p.ai}`);
  if (p.app) out.push(`- App: ${p.app}`);
  if (p.openNote) out.push(`- About the demo: ${p.openNote}`);
  if (p.local) out.push(`- Runs as: ${p.local}`);
  if (p.source) out.push(`- Source: ${p.source}`);
  out.push(`- On the portfolio: ${p.page}`);
  if (p.stats.length) out.push(`- In numbers: ${p.stats.join("; ")}`);
  out.push("", "Features:", "");
  for (const f of p.features) {
    out.push(`- **${f.title}:** ${f.text}`, ...f.details.map((t) => `  - ${t}`));
  }
  for (const set of p.notes) {
    out.push("", `${text(set.title) || "How it's designed"}:`, "");
    for (const n of list(set.items)) out.push(`- **${text(n.title)}:** ${text(n.text)}`, ...list(n.details).map((t) => `  - ${text(t)}`));
  }
  if (p.nerdy) {
    out.push("", `How it's built: ${text(p.nerdy.text)}`, "", ...list(p.nerdy.details).map((t) => `- ${text(t)}`),
      ...list(p.nerdy.specs).map(([k, v]) => `- ${k}: ${v}`));
  }
  return out.join("\n");
}

const when = (x) => [text(x.start), text(x.end)].filter(Boolean).join(" – ");
const md = [
  `# ${site.brand || site.title}`, "",
  `> ${headline} ${text(site.intro)}`, "",
  `${who} There are ${all.filter((p) => !p.versionOf).length} projects here, and ${usesAi.length} of them use AI. This is a plain-text copy of ${HOME}.`, "",
  `- Resume (PDF): ${HOME}resume.pdf`, ...links.map((l) => `- ${l.label}: ${l.url}`), `- GitHub: ${site.github}`, "",
  "## Projects that use AI", "", ...usesAi.map((p) => `- **${p.name}:** ${p.ai}`), "",
  "## Featured projects", "", featured.map(mdProject).join("\n\n"), "",
  "## More projects", "", rest.map(mdProject).join("\n\n"), "",
  `## Resume: ${resume.name}`, "", text(resume.title), "", text(resume.summary), "",
  "### Experience", "",
  ...list(resume.experience).flatMap((j) => [`**${text(j.role)}, ${text(j.org)}** (${[when(j), text(j.where)].filter(Boolean).join(", ")})`, "", ...list(j.points).map((t) => `- ${text(t)}`), ""]),
  "### Skills", "", ...list(resume.skills).map((g) => `- ${text(g.group)}: ${list(g.items).map(text).join(", ")}`), "",
  "### Education", "",
  ...list(resume.education).map((e) => `- ${text(e.school)}: ${[text(e.degree), text(e.note), when(e)].filter(Boolean).join(", ")}`)
].join("\n") + "\n";

// ---------- save ----------
function save(path, next, prev) {
  if (next !== prev) writeFileSync(at(path), next);
  console.log(`${path}: ${next === prev ? "unchanged" : "written"}, ${Math.round(Buffer.byteLength(next) / 1024)} KB`);
}
let old = "";
try { old = read("llms.txt"); } catch {}
save("index.html", index.slice(0, from + START.length) + "\n" + html + "\n" + index.slice(to), index);
save("llms.txt", md, old);
