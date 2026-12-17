// Whole runs, against stand-ins for two services, Discord, and the state's store, with the clock moved
// by the test. Each test is a short story of runs 3 minutes apart.

import assert from "node:assert/strict"
import { beforeEach, mock, test } from "node:test"

import { type Config, type Env, run } from "../src/index.ts"

const config: Config = {
  discord: { channel: "10", owner: "20" },
  services: [
    { name: "Relay", down: "Nobody can join.", url: "https://relay.example/ping" },
    { name: "Docs", down: "You can't read the docs.", url: "https://docs.example/", contains: "Welcome" },
  ],
}

const MINUTE = 60_000

/** What each service answers, by its host; a list answers each request in turn, its last one from then on. */
let answers: Record<string, Array<() => Response>>
/** Discord: the channel's messages by ID, the DMs sent, and whether it's down. */
let discord: { messages: Map<string, Message>; dms: { text: string; silent: boolean }[]; posted: number; isDown: boolean }
let stored: string | null

type Message = { flags: number; components: { accent_color?: number; components: { type: number; content?: string }[] }[] }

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
  const body = JSON.parse(String(init?.body))
  const [, channel, id] = /^\/api\/v10\/channels\/([\w-]+)\/messages(?:\/([\w-]+))?$/.exec(url.pathname) ?? []
  if (url.pathname === "/api/v10/users/@me/channels") return Response.json({ id: `dm-of-${body.recipient_id}` })
  if (channel === "dm-of-20") {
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

/** The one message in the channel, as its text. */
function shown(): string {
  assert.equal(discord.messages.size, 1)
  const [message] = discord.messages.values()
  return (message?.components[0]?.components ?? []).map((part) => part.content ?? "---").join("\n")
}

beforeEach(() => {
  mock.timers.reset()
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-20T17:00:00Z") })
  mock.method(console, "warn", () => undefined)
  mock.method(console, "error", () => undefined)
  answers = { "relay.example": [ok("")], "docs.example": [ok("Welcome")] }
  discord = { messages: new Map(), dms: [], posted: 0, isDown: false }
  stored = null
})

test("the first run posts the message, and the next ones edit it, with no DM while everything works", async () => {
  await after(0)
  assert.equal(shown(), "### Everything is working\n✅ Relay\n✅ Docs\n-# Checked <t:1797786000:R>")
  await after(3)
  assert.match(shown(), /Checked <t:1797786180:R>/)
  assert.deepEqual([discord.posted, discord.dms], [1, []])
})

test("a service that breaks moves to the top with what people can't do, and its owner hears once that it went down and silently that it's back", async () => {
  await after(0)
  answers["relay.example"] = [broken(502)]
  await after(3)
  assert.equal(shown(), "### ❌ Relay\nNobody can join.\n-# Down since <t:1797786180:t>\n---\n✅ Docs\n-# Checked <t:1797786180:R>")
  assert.equal([...discord.messages.values()][0]?.components[0]?.accent_color, 0xda373c)
  await after(3)
  assert.match(shown(), /Down since <t:1797786180:t>/)
  answers["relay.example"] = [ok("")]
  await after(3)
  assert.match(shown(), /^### Everything is working/)
  assert.deepEqual(discord.dms, [
    { text: "❌ **Relay** went down: <https://relay.example/ping> answered 502.", silent: false },
    { text: "✅ **Relay** came back after 6 minutes.", silent: true },
  ])
})

test("a failure that's over 20s later tells nobody anything", async () => {
  answers["relay.example"] = [broken(502), ok("")]
  await after(0)
  assert.match(shown(), /^### Everything is working/)
  assert.deepEqual(discord.dms, [])
})

test("everything breaking at once is one DM, which gives each service's own reason", async () => {
  answers = { "docs.example": [ok("Not found")] }
  await after(0)
  assert.equal(discord.dms.length, 1)
  assert.equal(discord.dms[0]?.text, "❌ **Relay** went down: <https://relay.example/ping> didn't answer: connection refused.\n❌ **Docs** went down: <https://docs.example/> answered without `Welcome`.")
  assert.doesNotMatch(shown(), /✅|---/)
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
  assert.match(shown(), /^### ❌ Docs/)
  await after(3)
  assert.equal(discord.dms.length, 1)
})

test("a gap in the runs longer than 10 minutes is a DM, and a late run isn't", async () => {
  await after(0)
  await after(9)
  assert.deepEqual(discord.dms, [])
  await after(40)
  assert.deepEqual(discord.dms, [{ text: "⚠️ I didn't check anything from <t:1797786540:t> to <t:1797788940:t>, so something was wrong with Cloudflare or with me.", silent: false }])
})

test("a status message someone deleted is posted again", async () => {
  await after(0)
  discord.messages.clear()
  await after(3)
  assert.match(shown(), /^### Everything is working/)
  assert.equal(discord.posted, 2)
})
