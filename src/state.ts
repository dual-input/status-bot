// What the bot remembers from one run to the next, and what it tells its owner when that changes.

import type { Found } from "./check.ts"
import type { Icons } from "./discord.ts"

export type State = {
  /** When the last run was, in ms, or null before the first. */
  ran: number | null
  /** Each service that's down, by its name, since the run that found it so, in ms. */
  down: Record<string, { since: number }>
  /** The DMs Discord hasn't taken yet, oldest first, which each run tries again. */
  unsent: Dm[]
  /** The status message's ID, or null before the first one is posted. */
  message: string | null
  /** The bot's icons, or null before they're uploaded. */
  icons: Icons | null
  history: History
}

/** What the web page's graphs and uptimes come from. Its days are UTC's, as `2026-12-17`. */
export type History = {
  /** When the first run was, in ms, or null before it. */
  from: number | null
  /** For each of the last `DAYS` days with a service down, how long each was, in ms, by its name. */
  down: Record<string, Record<string, number>>
  /** For each of those days with a gap in the runs, how long nothing was checked, in ms. Nobody knows what was up in it, so it counts as neither. */
  missed: Record<string, number>
}

/** How many days the history goes back, today among them. */
export const DAYS = 90

/**
 * A DM to the owner. A silent one makes no sound and no push. It carries no icon, since a phone's
 * notification shows one as its emoji's name, such as ":works_1a2b3c4d:" (unverified).
 */
export type Dm = { text: string; silent: boolean }

export const FIRST: State = { ran: null, down: {}, unsent: [], message: null, icons: null, history: { from: null, down: {}, missed: {} } }

/**
 * How long a gap between two runs has to be before the owner hears of it. Cloudflare starts some
 * runs late, so it's a few runs long: 3, at the every 3 minutes wrangler.jsonc sets.
 */
export const MISSED_AFTER = 10 * 60_000
/** The most DMs kept for later, so an owner who takes none doesn't make the state grow for good. */
const MOST_UNSENT = 20

/** The state after a run at `now` that found `found`, with a DM added for each thing the owner should hear. */
export function next(state: State, found: Found[], now: number): State {
  const dms: Dm[] = []
  if (state.ran !== null && now - state.ran > MISSED_AFTER) {
    dms.push({ text: `No checks ran from ${at(state.ran)} to ${at(now)}\n-# Cloudflare or the bot had a problem`, silent: false })
  }

  const down: State["down"] = {}
  const broke: string[] = []
  const back: string[] = []
  for (const { name, why } of found) {
    const before = state.down[name]
    if (why === undefined) {
      // Nothing was learned, so the service stays as the last run left it.
      if (before) down[name] = before
    } else if (why !== null) {
      down[name] = before ?? { since: now }
      if (!before) broke.push(`**${name}** went down\n-# ${why.charAt(0).toUpperCase()}${why.slice(1)}`)
    } else if (before) {
      back.push(`**${name}** came back after ${lasted(now - before.since)}`)
    }
  }
  if (broke.length > 0) dms.push({ text: broke.join("\n"), silent: false })
  if (back.length > 0) dms.push({ text: back.join("\n"), silent: true })
  return { ...state, ran: now, down, unsent: [...state.unsent, ...dms].slice(-MOST_UNSENT), history: lengthened(state, down, now) }
}

/**
 * The history after a run at `now` that found `down`. The time since the last run counts as down for
 * each service that run left down, unless it's a gap, when nothing was checked. A service found down
 * just now gets its day at once, with no time yet.
 */
function lengthened(state: State, down: State["down"], now: number): History {
  const today = dayOf(now)
  const oldest = dayOf(now - (DAYS - 1) * DAY_MS)
  const kept = <T>(days: Record<string, T>) => Object.fromEntries(Object.entries(days).filter(([day]) => day >= oldest))
  const days = kept(state.history.down)
  const missed = kept(state.history.missed)
  const spent = { ...days[today] }
  const last = state.ran ?? now
  if (now - last > MISSED_AFTER) {
    // Each day of the gap gets its own part of it, up to the midnight that ends the day.
    for (let from = Math.max(last, Date.parse(oldest)); from < now; ) {
      const day = dayOf(from)
      const to = Math.min(now, Date.parse(day) + DAY_MS)
      missed[day] = (missed[day] ?? 0) + to - from
      from = to
    }
  } else {
    for (const name of Object.keys(state.down)) spent[name] = (spent[name] ?? 0) + now - last
  }
  for (const name of Object.keys(down)) spent[name] ??= 0
  if (Object.keys(spent).length > 0) days[today] = spent
  return { from: state.history.from ?? now, down: days, missed }
}
export const DAY_MS = 24 * 60 * 60_000

/** The day a time is in, in UTC, such as `2026-12-17`. */
export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** A time as Discord shows it in each reader's own time zone, such as "5:48 PM". */
export function at(ms: number, style: "t" | "R" = "t"): string {
  return `<t:${Math.floor(ms / 1000)}:${style}>`
}

/** A length of time in words, such as "1 minute" or "2 hours 5 minutes". */
export function lasted(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`
  if (minutes < 60) return count(minutes, "minute")
  const left = minutes % 60
  return `${count(Math.floor(minutes / 60), "hour")}${left === 0 ? "" : ` ${count(left, "minute")}`}`
}
