// Whole runs, against stand-ins for two services, Discord, and the state's store, with the clock moved
// by the test. Each test is a short story of runs 3 minutes apart.

import assert from "node:assert/strict"
import { beforeEach, mock, test } from "node:test"

import { type Config, type Env, run } from "../src/index.ts"

const config: Config = {
  discord: { channel: "10", owner: "20", publicKey: "" },
  page: { title: "Our status", links: [] },
  services: [
    { name: "Relay", down: "Nobody can join.", url: "https://relay.example/ping" },
    { name: "Docs", down: "You can't read the docs.", url: "https://docs.example/", contains: "Welcome" },
  ],
}

const MINUTE = 60_000

/** What each service answers, by its host; a list answers each request in turn, its last one from then on. */
let answers: Record<string, Array<() => Response>>
/** Discord: the channel's messages by ID, the DMs sent, whether it's down or the owner takes no DMs, and the bot's emoji. */
let discord: { messages: Map<string, Message>; dms: { text: string; silent: boolean }[]; posted: number; isDown: boolean; takesDms: boolean; emojis: { id: string; name: string }[] }
let stored: string | null

type Part = { content?: string; accent_color?: number; components?: Part[] }
type Message = { flags: number; components: Part[] }

const ok = (text: string) => () => new Response(text)
const broken = (status: number) => () => new Response("", { status })

const fetch: typeof globalThis.fetch = async (input, init) => {
  const url = new URL(String(input))
  if (url.host !== "discord.com") {
    const list = answers[url.host] ?? []
    const answer = list.length > 1 ? list.shift() : list[0]
    if (!answer) throw new Error("connection refused")
    return answer()
  }
  if (discord.isDown) return new Response("<html>", { status: 503 })
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bot token")
  if (url.pathname === "/api/v10/applications/@me") return Response.json({ id: "30" })
  if (init?.method === "GET") return Response.json({ items: discord.emojis })
  const body = JSON.parse(String(init?.body))
  if (url.pathname === "/api/v10/applications/30/emojis") {
    assert.match(body.image, /^data:image\/png;base64,iVBOR/)
    discord.emojis.push({ id: String(discord.emojis.length + 1), name: body.name })
    return Response.json(discord.emojis.at(-1))
  }
  const [, channel, id] = /^\/api\/v10\/channels\/([\w-]+)\/messages(?:\/([\w-]+))?$/.exec(url.pathname) ?? []
  if (url.pathname === "/api/v10/users/@me/channels") return Response.json({ id: `dm-of-${body.recipient_id}` })
  if (channel === "dm-of-20") {
    if (!discord.takesDms) return Response.json({ code: 50007, message: "Cannot send messages to this user" }, { status: 403 })
    discord.dms.push({ text: body.content, silent: body.flags === 1 << 12 })
    return Response.json({ id: "dm" })
  }
  assert.equal(channel, "10")
  if (init?.method === "PATCH" && !discord.messages.has(String(id))) return Response.json({ code: 10008, message: "Unknown Message" }, { status: 404 })
  const kept = id ?? `message-${++discord.posted}`
  discord.messages.set(kept, body)
  return Response.json({ id: kept })
}

const env: Env = {
  DISCORD_BOT_TOKEN: "token",
  STATE: {
    get: async () => (stored === null ? null : JSON.parse(stored)),
    put: async (_, value) => void (stored = value),
  },
}

/** Moves the clock on and runs the bot. */
async function after(minutes: number): Promise<void> {
  mock.timers.tick(minutes * MINUTE)
  await run(config, env, fetch, async () => undefined)
}

/** A text with each of the bot's emoji as its icon's name, such as `[works]` for `<:works_1a2b3c4d:1>`. */
const plain = (text: string) => text.replace(/<:([a-z]+)_[0-9a-f]{8}:\d+>/g, "[$1]")

/** The one message in the channel, as its text, with each card in braces. */
function shown(): string {
  assert.equal(discord.messages.size, 1)
  const [message] = discord.messages.values()
  return (message?.components ?? []).map((part) => plain(part.components ? `{${part.components.map((inside) => inside.content).join("\n")}}` : (part.content ?? ""))).join("\n")
}

beforeEach(() => {
  mock.timers.reset()
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-20T17:00:00Z") })
  mock.method(console, "warn", () => undefined)
  mock.method(console, "error", () => undefined)
  answers = { "relay.example": [ok("")], "docs.example": [ok("Welcome")] }
  discord = { messages: new Map(), dms: [], posted: 0, isDown: false, takesDms: true, emojis: [] }
  stored = null
})

test("the first run posts the message, and the next ones edit it, with no DM while everything works", async () => {
  await after(0)
  assert.equal(shown(), "-# Everything is working\n[works]Relay\n[works]Docs\n-# [checked]\u2009Checked <t:1797786000:R>")
  await after(3)
  assert.match(shown(), /Checked <t:1797786180:R>/)
  assert.deepEqual([discord.posted, discord.dms], [1, []])
})

test("a service that breaks gets a red card above the rest with what people can't do, and its owner hears once that it went down and silently that it's back", async () => {
  await after(0)
  answers["relay.example"] = [broken(502)]
  await after(3)
  assert.equal(shown(), "{### Relay\u2002[down]\nNobody can join.\n-# Down since <t:1797786180:t> · 1 minute}\n[works]Docs\n-# [checked]\u2009Checked <t:1797786180:R>")
  assert.equal([...discord.messages.values()][0]?.components[0]?.accent_color, 0xe5534b)
  await after(3)
  assert.match(shown(), /Down since <t:1797786180:t> · 3 minutes/)
  answers["relay.example"] = [ok("")]
  await after(3)
  assert.match(shown(), /^-# Everything is working/)
  assert.deepEqual(discord.dms, [
    { text: "**Relay** went down\n-# Answered 502", silent: false },
    { text: "**Relay** came back after 6 minutes", silent: true },
  ])
})

test("a failure that's over 20s later tells nobody anything", async () => {
  answers["relay.example"] = [broken(502), ok("")]
  await after(0)
  assert.match(shown(), /^-# Everything is working/)
  assert.deepEqual(discord.dms, [])
})

test("a service that turns the check away for asking too often stays as it was, working or down", async () => {
  answers["relay.example"] = [broken(429)]
  await after(0)
  assert.match(shown(), /^-# Everything is working/)
  answers["relay.example"] = [broken(502)]
  await after(3)
  answers["relay.example"] = [broken(429)]
  await after(3)
  assert.match(shown(), /^\{### Relay/)
  assert.deepEqual(discord.dms.map(({ text }) => text), ["**Relay** went down\n-# Answered 502"])
})

test("everything breaking at once is one DM, which gives each service's own reason", async () => {
  answers = { "docs.example": [ok("Not found")] }
  await after(0)
  assert.equal(discord.dms.length, 1)
  assert.equal(discord.dms[0]?.text, "**Relay** went down\n-# Didn't answer: connection refused\n**Docs** went down\n-# Answered without `Welcome`")
  assert.match(shown(), /^\{.*Relay[^}]*\}\n\{.*Docs[^}]*\}\n-# \[checked\]/)
})

test("a DM Discord didn't take goes out once Discord is back, and the message catches up", async () => {
  await after(0)
  discord.isDown = true
  answers["docs.example"] = [broken(500)]
  await after(3)
  assert.deepEqual(discord.dms, [])
  discord.isDown = false
  await after(3)
  assert.equal(discord.dms.length, 1)
  assert.match(shown(), /^\{### Docs/)
  await after(3)
  assert.equal(discord.dms.length, 1)
})

test("a gap in the runs longer than 10 minutes is a DM, and a late run isn't", async () => {
  await after(0)
  await after(9)
  assert.deepEqual(discord.dms, [])
  await after(40)
  assert.deepEqual(discord.dms, [{ text: "No checks ran from <t:1797786540:t> to <t:1797788940:t>\n-# Cloudflare or the bot had a problem", silent: false }])
})

test("the bot uploads its icons once, and takes the ones its application already has", async () => {
  await after(0)
  assert.deepEqual(discord.emojis.map(({ name }) => name.replace(/_.*/, "")), ["checked", "down", "works"])
  await after(3)
  stored = null
  discord.messages.clear()
  await after(3)
  assert.equal(discord.emojis.length, 3)
  assert.match(shown(), /\[works\]Relay/)
})

test("an owner who takes no DMs still gets a current message, and keeps the newest 20 DMs", async () => {
  discord.takesDms = false
  for (let i = 0; i < 30; i++) {
    answers["relay.example"] = [i % 2 === 0 ? broken(500) : ok("")]
    await after(3)
  }
  assert.match(shown(), /^-# Everything is working/)
  assert.equal(JSON.parse(stored ?? "").unsent.length, 20)
})

test("the history counts each day's downtime from one run to the next, and forgets days past 90", async () => {
  const history = () => JSON.parse(stored ?? "").history
  await after(0)
  assert.deepEqual(history(), { from: Date.parse("2026-12-20T17:00:00Z"), down: {}, missed: {} })
  answers["relay.example"] = [broken(502)]
  await after(3)
  assert.deepEqual(history().down, { "2026-12-20": { Relay: 0 } })
  await after(3)
  answers["relay.example"] = [ok("")]
  await after(3)
  assert.deepEqual(history().down, { "2026-12-20": { Relay: 6 * MINUTE } })
  await after(89 * 24 * 60)
  assert.deepEqual(Object.keys(history().down), ["2026-12-20"])
  await after(24 * 60)
  assert.deepEqual(history().down, {})
  assert.equal(Object.keys(history().missed).length, 90)
})

test("a gap in the runs counts as neither up nor down, on each day it covers", async () => {
  const history = () => JSON.parse(stored ?? "").history
  answers["relay.example"] = [broken(502)]
  await after(0)
  await after(120)
  assert.deepEqual([history().down, history().missed], [{ "2026-12-20": { Relay: 0 } }, { "2026-12-20": 120 * MINUTE }])
  // From 19:00 on the 20th to 01:00 on the 22nd: 5 hours, a whole day, and 1 hour.
  await after(30 * 60)
  assert.deepEqual(history().missed, { "2026-12-20": 420 * MINUTE, "2026-12-21": 1440 * MINUTE, "2026-12-22": 60 * MINUTE })
})

test("a state an older version left gets what it lacks", async () => {
  await after(0)
  const { history: _, ...older } = JSON.parse(stored ?? "")
  stored = JSON.stringify(older)
  await after(3)
  assert.equal(JSON.parse(stored ?? "").history.from, Date.parse("2026-12-20T17:03:00Z"))
  assert.equal(discord.posted, 1)
})

test("a status message someone deleted is posted again", async () => {
  await after(0)
  discord.messages.clear()
  await after(3)
  assert.match(shown(), /^-# Everything is working/)
  assert.equal(discord.posted, 2)
})
