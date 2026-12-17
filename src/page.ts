// The web page, which shows what the last run found, as the status message on Discord does: a card for
// each service that's down above the list of those that work. It's one document, which asks for itself
// again each minute, and its script only puts a time in the visitor's own time zone and keeps the theme
// they pick.

import type { Service } from "./check.ts"
import { DAY_MS, DAYS, dayOf, type History, lasted, MISSED_AFTER, type State } from "./state.ts"

export type Page = {
  /** What the page is called, in its tab and at its top. */
  title: string
  /** The links at its foot. */
  links: { name: string; url: string }[]
}

/** The HTML of the page at `now`. Its font and its tab's icon are files in public/, which Cloudflare serves. */
export function statusPage(page: Page, services: Service[], state: State & { ran: number }, now: number): string {
  const down = services.filter(({ name }) => state.down[name])
  const working = services.filter(({ name }) => !state.down[name])
  const cards = down.map((s) => {
    const since = state.down[s.name]?.since ?? now
    return `<section class="card outage"><h2>${safe(s.name)} ${CROSS}${uptime(s.name, state, now)}</h2><p>${safe(s.down)}</p><small>Down since ${time(since)} · ${lasted(now - since)}</small>${graph(s.name, state.history, now)}</section>`
  })
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta http-equiv="refresh" content="60">
<title>${safe(page.title)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon.png">
<script>try { document.documentElement.dataset.theme = localStorage.theme ?? "system" } catch {}</script>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>${BEAT}${safe(page.title)}</header>
${down.length === 0 ? "<h1>Everything is working</h1>" : cards.join("\n")}
${working.length === 0 ? "" : `<ul class="card">${working.map(({ name }) => `<li><div>${CHECK}${safe(name)}${uptime(name, state, now)}</div>${graph(name, state.history, now)}</li>`).join("")}</ul>`}
<p class="span"><span>${DAYS} days ago</span><span>Today</span></p>
<p class="ran">${CLOCK}Checked ${lasted(now - state.ran)} ago</p>
</main>
<footer>
<nav>${page.links.map(({ name, url }) => `<a href="${safe(url)}">${safe(name)}</a>`).join("")}</nav>
<div class="themes" role="group" aria-label="Theme">${THEMES}</div>
</footer>
<script>${SCRIPT}</script>
</body>
</html>
`
}

/**
 * How much of the last `DAYS` days a service was up, or of the time since the bot's first run if that's
 * shorter, leaving out the time nothing was checked. It's rounded down, so only a service that was
 * never down shows 100%.
 */
function uptime(name: string, { history, down, ran }: State & { ran: number }, now: number): string {
  const sum = (times: number[]) => times.reduce((all, ms) => all + ms, 0)
  // The history ends at the last run, and a service that run left down is down until the next, unless
  // the next is late enough to be a gap.
  const since = now - ran
  const gap = since > MISSED_AFTER
  const start = Math.max(history.from ?? now, Date.parse(dayOf(now - (DAYS - 1) * DAY_MS)))
  const watched = now - start - sum(Object.values(history.missed)) - (gap ? since : 0)
  const spent = sum(Object.values(history.down).map((day) => day[name] ?? 0)) + (down[name] && !gap ? since : 0)
  const share = watched > 0 ? Math.max(0, 1 - spent / watched) : 1
  return `<span class="up">${Math.floor(share * 10_000) / 100}% uptime</span>`
}

/** A day with a service down for this long or longer is red, and one with less is amber. */
const LONG_MS = 60 * 60_000

/** A bar's share of its day's width, the rest of which is the gap after it. The last day has no gap, so the graph ends where its card's text does. */
const BAR = 0.7
/** The width of a day, in percent of the graph's, so the bars stretch with the page and their corners, in pixels, keep their shape. */
const DAY = 100 / (DAYS - 1 + BAR)

/**
 * A bar for each of the last `DAYS` days, today's at the right: green, amber, red, or gray for one with
 * no checks, as before the bot's first day. It's SVG, since a browser rounds the edges of HTML's boxes
 * to whole pixels, which made some bars wider than others at some scales.
 */
function graph(name: string, history: History, now: number): string {
  let bad = 0
  const bars = Array.from({ length: DAYS }, (_, i) => {
    const ms = now - (DAYS - 1 - i) * DAY_MS
    const day = dayOf(ms)
    const down = history.down[day]?.[name]
    const missed = history.missed[day] ?? 0
    const unseen = history.from === null || day < dayOf(history.from) || missed >= DAY_MS
    if (down !== undefined) bad++
    const said = [down !== undefined && `down for ${lasted(down)}`, missed > 0 && `no checks for ${lasted(missed)}`].filter(Boolean).join(", ")
    const date = new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    const kind = down !== undefined ? (down < LONG_MS ? "some" : "long") : unseen ? "none" : "fine"
    return `<rect class="${kind}" x="${(i * DAY).toFixed(3)}%" width="${(BAR * DAY).toFixed(3)}%" height="100%" rx="2">${said && `<title>${date}: ${said}</title>`}</rect>`
  })
  return `<svg class="graph" role="img" aria-label="Down on ${bad} of the last ${DAYS} days">${bars.join("")}</svg>`
}
/** A time of day, in UTC until the page's script puts it in the visitor's time zone. */
function time(ms: number): string {
  const iso = new Date(ms).toISOString()
  return `<time datetime="${iso}">${iso.slice(11, 16)} UTC</time>`
}

const safe = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")

// Each icon's box ends at the edges of its drawing, where Lucide's has room around it, so an icon's
// left edge lines up with the text above and below it.
const icon = (name: string, box: string, width: number, paths: string) => `<svg class="${name}" viewBox="${box}" width="${width}" aria-hidden="true">${paths}</svg>`
const CHECK = icon("works", "3 5 18 13", 14, '<path d="M20 6 9 17l-5-5"/>')
const CROSS = icon("down", "5 5 14 14", 11, '<path d="M18 6 6 18M6 6l12 12"/>')
const CLOCK = icon("checked", "1 1 22 22", 14, '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>')
/** The heartbeat of public/icon.svg, with no tile, since the tile's black vanishes into the dark page. */
const BEAT = icon("beat", "1.9 4.4 28.2 23.2", 26, '<path d="M4 16H9L13 6.5L19 25.5L23 16H28"/>')

/** The theme switch's buttons: the system's theme, light, and dark. */
const THEMES = [
  ["system", '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>'],
  ["light", '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'],
  ["dark", '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'],
]
  .map(([theme, paths]) => `<button type="button" value="${theme}" title="${theme?.charAt(0).toUpperCase()}${theme?.slice(1)}">${icon("theme", "0 0 24 24", 15, paths ?? "")}</button>`)
  .join("")

/** The times, then the theme switch, so a browser that keeps nothing for a page still gets its times. */
const SCRIPT = `
for (const t of document.querySelectorAll("time")) t.textContent = new Date(t.dateTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
const root = document.documentElement, buttons = document.querySelectorAll(".themes button")
const show = () => { for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === (root.dataset.theme ?? "system"))) }
for (const b of buttons) b.onclick = () => { root.dataset.theme = b.value; show(); localStorage.theme = b.value }
show()
`

/** Dual Input's colors, light and dark, and its typeface. */
const STYLE = `
@font-face { font-family: Geist; font-weight: 100 900; src: url("/geist.woff2") format("woff2"); }
:root {
  color-scheme: light dark;
  --page: light-dark(#ffffff, #0a0a0a);
  --text: light-dark(#0a0a0a, #fafafa);
  --card: light-dark(#ffffff, #171717);
  --line: light-dark(rgba(0, 0, 0, 0.1), rgba(255, 255, 255, 0.1));
  --muted: light-dark(#737373, #a1a1a1);
  --main: light-dark(#0369a1, #74d4ff);
  --works: light-dark(#15803d, #6fd58d);
  --some: light-dark(#d97706, #f1be4d);
  --down: light-dark(#dc2626, #ea7977);
}
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
* { box-sizing: border-box; margin: 0; }
body { display: flex; flex-direction: column; min-height: 100dvh; background: var(--page); color: var(--text); font: 400 15px/23px Geist, system-ui, sans-serif; }
main, footer { width: 100%; max-width: 660px; margin: 0 auto; padding: 0 20px; }
main { padding-top: clamp(28px, 9vh, 88px); padding-bottom: 48px; }
svg { flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
header { display: flex; align-items: center; justify-content: center; gap: 11px; margin-bottom: 26px; font-weight: 600; }
h1 { margin-bottom: 24px; text-align: center; font-size: 28px; font-weight: 600; line-height: 36px; letter-spacing: -0.02em; }
h2 { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 600; line-height: 24px; }
small { display: block; margin-top: 6px; color: var(--muted); font-size: 13px; line-height: 18px; }
ul { padding: 0; list-style: none; }
li { padding: 12px 18px 15px; }
li div:first-child { display: flex; align-items: center; gap: 12px; }
li + li { border-top: 1px solid var(--line); }
.graph { display: block; width: 100%; height: 22px; margin-top: 9px; stroke: none; }
.fine { fill: var(--works); opacity: 0.8; }
.none { fill: var(--line); }
.some { fill: var(--some); }
.long { fill: var(--down); }
.span { display: flex; justify-content: space-between; margin-top: -4px; padding: 0 19px; color: var(--muted); font-size: 12px; line-height: 18px; }
.ran { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 20px; color: var(--muted); font-size: 13px; line-height: 18px; }
footer { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-bottom: 24px; color: var(--muted); font-size: 13px; line-height: 18px; }
nav { display: flex; gap: 18px; }
.themes { display: flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 999px; }
button { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 999px; background: none; color: inherit; cursor: pointer; }
button:hover { color: var(--text); }
button[aria-pressed="true"] { background: var(--line); color: var(--text); }
:focus-visible { outline: 2px solid var(--main); outline-offset: 2px; }
a { color: inherit; text-decoration: none; }
a:hover { color: var(--text); }
.card { margin-bottom: 12px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); }
.outage { padding: 15px 18px 17px; }
.outage .graph { margin-top: 14px; }
.beat { color: var(--main); stroke-width: 4.2; }
.works { color: var(--works); }
.down { color: var(--down); }
.up { margin-left: auto; color: var(--muted); font-size: 13px; font-weight: 400; font-variant-numeric: tabular-nums; }
`
