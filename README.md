# Projects

Jen's portfolio: https://jkw2lo.github.io/projects/

A static site that reads each project's `overview/overview.json` (the same file the launchpad's About pages use) and lays it out as a home page and one page per project. Nothing to build; GitHub Pages serves this folder as is.

## Curating

Everything is in `site.json`:

- `headline`, `intro`: the top of the home page. Words between asterisks in the headline (`*purpose-built*`) are set in the site's colour.
- `closing`: the big line at the bottom of every page, above the email address and the resume.
- `featured`: repos in the slide show above the grid, in order (up to 4; also the resume's Selected projects). It moves on every 6 seconds, pauses under the pointer, and stops for the visit once someone picks a name or clicks the picture. In edit mode the home page has a panel to add, remove and reorder them.
- `blurbs`: the paragraph beside each featured project, by repo. Without one, it's the project's pitch and the text of its first two features.
- `showFirst`: the projects that come first among all projects, in order: in the grid and in each filter. The rest follow in the order of `projects`. The grid (More projects) leaves out the featured ones and shows the first 9, with a button for the rest. Previous / Next goes through `featured` first, then the same order. Visitors only see the order; in edit mode the home page has a panel to change it.
- `projects`: every repo on the site, in grid order, each with a `group` (one of `groups`, which become the filter buttons). Remove a line to hide a project. An entry can add `"links": [{ "label": "…", "url": "…" }]` (up to 3): extra buttons beside Source on its page, for something the app made (Photobook Studio links `outputs/japanese-teas-poster.pdf`). Files like that live in `outputs/`. With a `setup` (`{ "title", "needs", "steps": [{ "title", "text", "copy" }] }`), the button downloads the file and opens those steps; `copy` is something to paste, with a Copy button, and `needs` is what a phone is told instead of downloading (Callback, Browser Buddy). With an `image` (and a `note` and `alt`), the button opens a page here instead, showing the picture with a button to the file (`#photobook-studio/japanese-teas-poster`). `button` names that button.
- `email`: the address **Get in touch** shows, in the nav, the nudge and the bottom of every page, with a button to copy it. It's shown as text, so nothing opens a mail app.

A project whose app lives somewhere other than its own Pages site gets `"app": "<its address>"` instead: the Open button goes there, and its overview and screenshots live here under `local/<repo>/` (Shop OS opens the offline edition; Value Maxxing and Background Studio open their demos, with `"open": "Try the demo"` for the button). `"openNote"` adds a line under the buttons, such as what the demo leaves out (Trip Planner). Its timeline still comes from the repo's own commits.

An entry can also add `"examples"`: a grid of things the app made, for visitors to open, shown on its page after the features. `{ "title", "note", "more": { "label", "url" }, "items": [{ "label", "note", "url" }] }`, up to 9 items. Value Maxxing uses it for its sample reports, each opening straight to that report in the demo (`…/value-maxxing/#<report-slug>`).

A project that doesn't have a Pages site (a Chrome extension, a Mac app, a private repo) gets `"local": "<how it runs>"` in its entry. Its overview, screenshots and `shots.json` then live in this repo under `local/<repo>/`, along with `days.json` (its commit days, for the timeline, taken from the project's own git history). Its page shows the `local` text where the Open button would be, unless it has a download with a `setup`, which says the same. If its repo is public on GitHub, add `"source": true` and the nerdy details get a Source code button, as every Pages project's do (Browser Buddy). If the public code is somewhere else, `source` can be its address instead (Trip Planner).

### Project pages

`pages.json` holds what this site adds to a project's page, by repo. Everything is optional, and all its text can be changed in edit mode:

- `phones`: up to 4 phone screens, shown side by side first on the page and in the home page's slide show (`{ "alt", "images" }`; phones show the first 3). Without it, the overview's own `screens` come first.
- `slides`: more pictures for the slide show at the top (`[{ "src", "alt" }]`).
- `features`: replaces the overview's features with longer ones: `[{ "title", "text", "details", "media" }]`, where each of `media` is a picture or a set of phone screens.
- `showcase`: a wall of what it can make: `{ "title", "groups": [{ "title", "text", "cols", "items": [{ "image", "label" }] }] }`. Each group is one row of `cols` that scrolls sideways. Photobook Studio's templates and stickers, made with the app's own code from its sample trip.
- `notes`: how it was designed: `{ "title", "items": [{ "title", "text", "details", "image", "alt", "wide" }] }`. The picture is a phone screen beside the text, or with `"wide": true` a 16:10 one above it. The featured projects have their design challenges here. `steps` is a second section like it, for how something works (Value Maxxing).
- `nerdy`: the nerdy details, a few lines beside a spec sheet: `{ "text", "details", "specs": [["Built with", "…"]] }`. Every project has one.
- `earlier`: the version before this one, when it has a page here too: `{ "repo", "title", "text", "button", "open" }` (the last two name its buttons). Shown as a box after the nerdy details, with buttons to that page and its app. The earlier project keeps its page and address, but is left out of the grid, the filters and Previous / Next, and its Back link goes to the newer one (Trip Planner and Trip Board).
- `ai`: a sentence or two on how the project uses AI, for the plain-text version of the site. Only on the ones that do.

Their pictures live in `stage/<project>/`, with the `shots.json` that made them where there is one.

A project page lives at `#<slug>`, where the slug is the project's name in lowercase with dashes (`#writers-blocks`).

## Timeline

The home page can end with a timeline (`"timeline": true` in `site.json`, or the switch in edit mode; it's off for now): one row per month, listing the projects started that month. Only a project's first day of work counts, since later commits are often screenshots or small fixes and would make the work look bigger than it was. `tools/timeline.mjs` makes `timeline.json` from each repo's commit history, leaving out commits whose message mentions the overview. The Timeline workflow runs it every morning and commits the result when it changes; run it by hand from the Actions tab, or locally with `node tools/timeline.mjs`.

## The nudge

After a minute of looking around (counted only while the tab is in view), a small card in the corner suggests the resume and Get in touch. It shows once per visit, and never on the resume or stats pages or in edit mode. On a local copy, `?nudge-now` shows it after 3 seconds.

## Editing the text

Open `#stats` once in a browser and the nav there gains **Views** and **Edit** (visitors never see them). Press **Edit** on any page: a GitHub popup asks for repo access, then every piece of text on the site gets a dashed outline: click it and type. Pending changes stay as you move between pages; **Save** commits them, one commit per repo, to `site.json` or that project's `overview.json` (the resume has its own form, below), so the launchpad's About pages change too. Text that's too long for its spot turns red and blocks saving. The live site catches up a minute or two after saving.

The access lives only in that tab: reload, or press **Done**, and you're out of edit mode. On a local copy, `?edit-preview` shows edit mode without signing in (Save won't work there).

## Resume

`resume.json` becomes the `#resume` page. Fill it in with a form: press **Edit**, open **Resume** (dotted in your nav until a resume exists; visitors don't see the link until then), and add, remove or reorder jobs, points, skills, schools and links. **Preview** shows the page as visitors will see it, and **Save** writes the whole file (the first save creates it). Empty boxes are left out. The file looks like this:

```json
{
  "name": "", "title": "", "location": "",
  "links": [{ "label": "LinkedIn", "url": "https://…" }],
  "summary": "",
  "experience": [{ "role": "", "org": "", "where": "", "start": "2022", "end": "Present", "points": [""] }],
  "education": [{ "school": "", "degree": "", "start": "", "end": "", "note": "" }],
  "skills": [{ "group": "Design", "items": ["", ""] }]
}
```

The **Download PDF** button serves `resume.pdf`, which is the same page printed: the Resume PDF workflow remakes it whenever `resume.json` or the site's code changes (or locally: `node tools/resume-pdf.mjs`), so a save from the form updates the PDF a few minutes later.

## Demo or fresh start

**Open the app** links add `?from=portfolio`. An app that has `demo-welcome.js` then offers a visitor with nothing saved two ways in: **See the demo** (the app filled with sample data, so nothing is locked and there's no setup) or **Start fresh**. While the demo is in use, a small banner offers Start fresh. Anyone arriving another way never sees it.

`tools/demo-welcome.js` is the master copy; each app keeps its own copy and supplies its sample and how to clear it (see the comment at the top of the file). An app can also give a `tour`: a few steps, each going to a screen and lighting up one part with a sentence about it, run right after the demo loads. So far: Nihongo Quest, Hanzi Quest, Cantonese Quest, Writers Blocks, Trip Board, Trip Planner and UI Field Guide, all with walk-throughs.

**Trip Planner's app is served from here**, in `trip-planner/`, because its own repo (`trip_planner_v2`) is private. `index.html` is the demo, and `trip-planner-full.html` is the full version, for people to download and publish as their own Claude artifact. Don't edit either: run `node tools/trip-planner.mjs`, which remakes both from `../trip_planner_v2/Trip Board V2.html`. Run it again whenever that app changes.

**[DEMO.md](DEMO.md) is the style guide**: when the overlay shows, what the demo should be, the shape and wording of a walk-through (with limits), and the steps for adding it to another app. Follow it so every project's welcome looks and reads the same.

## Views

Visits are counted in Firestore `showcase_visits` (project github-projects-5d4e4): one per browser session for the home page (`pf`) and each project page (`pp-<slug>`). A link you send carries a tag (letters, digits and dashes, up to 16), and its visits are counted separately as `pf-<tag>`, so you can tell which link was opened. The link carries it as `?ref=<tag>` (older `?for=<tag>` links still work). The page takes it out of the address bar once it has read it, so visitors only see the plain address, and remembers it for the rest of the visit. Visits from browsers driven by software (headless Chrome, test tools, Claude's own browser, search crawlers) are counted as `a-<code>` instead, and Views shows them as one number apart from the rest.

The resume counts `rv` (viewed) and `rd` (downloaded), with `-<tag>` for a tagged link.

See the numbers at `#stats` (sign in with the launchpad account): one row per tag with its visits, resume views and downloads. **Make a link to send** at the top of that page turns a company name into the tag and gives a link to the home page and one straight to the resume, ready to copy. Opening `#stats` also marks that browser as yours, so your own visits aren't counted. Each row also has an **Automated** column: opens by software, such as a company's email link scanner, kept out of the visit counts. Under it, **Recent visits** lists the latest 150 visits with their date and time, the link and what was opened (the home page, a project, the resume), with a line wherever there's a gap of over half an hour, so one person's visit reads as a group. Each link's row also lists the projects it opened, by name, in the order first opened (with "× 2" for one opened in more than one visit). Project pages opened from a tagged link are counted as `pt-<4-character code for the project>-<tag>`, so they fit Firestore's 24 characters.

## Plain text

`site.js` draws the whole site, so anything that reads the page without running JavaScript (search engines, AI assistants) would see no projects. `tools/plain-text.mjs` writes a plain version for them from the same files: a short one inside `<main>` in `index.html`, which visitors never see unless JavaScript is off, and everything (with the resume) in `llms.txt`. The Plain text workflow runs it when `site.json`, `pages.json`, `resume.json` or `local/` change, and every morning to catch changes to the apps' own overviews. Don't edit either by hand. The email address is left out of both, since it's what spam bots look for.

## Share image

`og.png` is the preview shown when the link is pasted into LinkedIn, Slack or iMessage. It was made with the launchpad's `tools/shoot.mjs`; redo it after changing the headline.
