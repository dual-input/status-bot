// The web page, which shows what the last run found, as the status message on Discord does: a card for
// each service that's down above the list of those that work. It's one document with no script but the
// line that puts a time in the visitor's own time zone, and it asks for itself again each minute.

import type { Service } from "./check.ts"
import { DAY_MS, DAYS, dayOf, type History, lasted, type State } from "./state.ts"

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
<style>${STYLE}</style>
</head>
<body>
<main>
<header>${BEAT}${safe(page.title)}</header>
${down.length === 0 ? "<h1>Everything is working</h1>" : cards.join("\n")}
${working.length === 0 ? "" : `<ul class="card">${working.map(({ name }) => `<li><div>${CHECK}${safe(name)}${uptime(name, state, now)}</div>${graph(name, state.history, now)}</li>`).join("")}</ul>`}
<p class="span"><span>${DAYS} days ago</span><span>Today</span></p>
<footer>${CLOCK}<span>Checked ${lasted(now - state.ran)} ago</span><nav>${page.links.map(({ name, url }) => `<a href="${safe(url)}">${safe(name)}</a>`).join("")}</nav></footer>
</main>
<script>for (const t of document.querySelectorAll("time")) t.textContent = new Date(t.dateTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })</script>
</body>
</html>
`
}

/**
 * How much of the last `DAYS` days a service was up, or of the time since the bot's first run if that's
 * shorter. It's rounded down, so only a service that was never down shows 100%.
 */
function uptime(name: string, { history, down, ran }: State & { ran: number }, now: number): string {
  const watched = now - Math.max(history.from ?? now, Date.parse(dayOf(now - (DAYS - 1) * DAY_MS)))
  const past = Object.values(history.down).reduce((ms, day) => ms + (day[name] ?? 0), 0)
  // The history ends at the last run, and a service that run left down is down until the next.
  const spent = past + (down[name] ? now - ran : 0)
  const share = watched > 0 ? Math.max(0, 1 - spent / watched) : 1
  return `<span class="up">${Math.floor(share * 10_000) / 100}% uptime</span>`
}

/** A day with a service down for this long or longer is red, and one with less is amber. */
const LONG_MS = 60 * 60_000

/** A bar for each of the last `DAYS` days, today's at the right: green, amber, red, or gray before the bot's first day. */
function graph(name: string, history: History, now: number): string {
  let bad = 0
  const bars = Array.from({ length: DAYS }, (_, i) => {
    const ms = now - (DAYS - 1 - i) * DAY_MS
    const day = dayOf(ms)
    const down = history.down[day]?.[name]
    if (down !== undefined) {
      bad++
      const said = new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
      return `<i class="${down < LONG_MS ? "some" : "long"}" title="${said}: down for ${lasted(down)}"></i>`
    }
    return history.from === null || day < dayOf(history.from) ? '<i class="none"></i>' : "<i></i>"
  })
  return `<div class="graph" role="img" aria-label="Down on ${bad} of the last ${DAYS} days">${bars.join("")}</div>`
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

/** Dual Input's colors, dark and light, and its typeface. */
const STYLE = `
@font-face { font-family: Geist; font-weight: 100 900; src: url("/geist.woff2") format("woff2"); }
:root { --page: #0a0a0a; --text: #fafafa; --card: #171717; --line: rgba(255, 255, 255, 0.1); --muted: #a1a1a1; --main: #74d4ff; --works: #6fd58d; --some: #f1be4d; --down: #ea7977; }
@media (prefers-color-scheme: light) {
  :root { --page: #ffffff; --text: #0a0a0a; --card: #ffffff; --line: rgba(0, 0, 0, 0.1); --muted: #737373; --main: #0369a1; --works: #15803d; --some: #d97706; --down: #dc2626; }
}
* { box-sizing: border-box; margin: 0; }
body { background: var(--page); color: var(--text); font: 400 15px/23px Geist, system-ui, sans-serif; }
main { max-width: 620px; margin: 0 auto; padding: clamp(28px, 9vh, 88px) 20px 40px; }
svg { flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
header { display: flex; align-items: center; gap: 11px; margin-bottom: 30px; font-weight: 600; }
h1 { margin-bottom: 18px; font-size: 28px; font-weight: 600; line-height: 36px; letter-spacing: -0.02em; }
h2 { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 600; line-height: 24px; }
small { display: block; margin-top: 6px; color: var(--muted); font-size: 13px; line-height: 18px; }
ul { padding: 0; list-style: none; }
li { padding: 12px 18px 15px; }
li div:first-child { display: flex; align-items: center; gap: 12px; }
li + li { border-top: 1px solid var(--line); }
.graph { display: flex; gap: 2px; height: 22px; margin-top: 9px; }
.graph i { flex: 1; border-radius: 1px; background: var(--works); opacity: 0.8; }
.graph i:hover { opacity: 1; }
.graph .none { background: var(--line); opacity: 1; }
.graph .some { background: var(--some); opacity: 1; }
.graph .long { background: var(--down); opacity: 1; }
.span { display: flex; justify-content: space-between; margin-top: -4px; padding: 0 19px; color: var(--muted); font-size: 12px; line-height: 18px; }
@media (max-width: 480px) { .graph { gap: 1px; } .graph i { border-radius: 0; } }
footer { display: flex; align-items: center; gap: 8px; margin-top: 18px; color: var(--muted); font-size: 13px; line-height: 18px; white-space: nowrap; }
nav { display: flex; gap: 16px; margin-left: auto; }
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
