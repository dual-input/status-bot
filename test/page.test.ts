// The Worker's requests: the web page, from what the last run left in the state, and Discord's checks of
// the bot's address, signed as Discord signs them.

import assert from "node:assert/strict"
import { generateKeyPairSync, sign } from "node:crypto"
import { test } from "node:test"

import { answer, type Config } from "../src/index.ts"
import { FIRST, type State } from "../src/state.ts"

const { publicKey, privateKey } = generateKeyPairSync("ed25519")

const config: Config = {
  discord: { channel: "10", owner: "20", publicKey: Buffer.from(publicKey.export({ format: "jwk" }).x ?? "", "base64url").toString("hex") },
  page: { title: "Our status", links: [{ name: "Docs", url: "https://docs.example/?a=1&b=2" }] },
  services: [
    { name: "Relay", down: "Joining isn't possible <yet>.", url: "https://relay.example/ping" },
    { name: "Docs", down: "The docs are unavailable.", url: "https://docs.example/" },
  ],
}

const MINUTE = 60_000

/** What the Worker answers a request with, while its state is `state`. */
const ask = (state: State | null, path: string, init?: RequestInit) =>
  answer(config, { DISCORD_BOT_TOKEN: "token", STATE: { get: async () => state, put: async () => undefined } }, new Request(`https://status.example${path}`, init))

/** The page's text, with each icon as its name, such as `[works]`. */
async function text(response: Response): Promise<string> {
  const body = (await response.text()).replace(/[\s\S]*<main>/, "").replace(/<script>[\s\S]*/, "")
  return body.replace(/<svg class="(\w+)"[\s\S]*?<\/svg>/g, "[$1]").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
}

test("the page lists what works, and how long ago the last run was", async () => {
  const page = await ask({ ...FIRST, ran: Date.now() - 2 * MINUTE }, "/")
  assert.equal(page.headers.get("Content-Type"), "text/html; charset=utf-8")
  assert.equal(await text(page), "[beat]Our status Everything is working [works]Relay [works]Docs [checked] Checked 2 minutes ago Docs")
})

test("a service that's down has a card above the rest, its words are escaped, and its time is one the visitor's browser can read", async () => {
  const since = Date.UTC(2026, 11, 20, 16, 48)
  const page = await ask({ ...FIRST, ran: Date.now(), down: { Relay: { since } } }, "/")
  const body = await page.clone().text()
  assert.match(body, /<time datetime="2026-12-20T16:48:00.000Z">16:48 UTC<\/time>/)
  assert.match(body, /href="https:\/\/docs\.example\/\?a=1&amp;b=2"/)
  assert.match(await text(page), /^\[beat\]Our status Relay \[down\] Joining isn't possible &lt;yet>\. Down since 16:48 UTC · .* \[works\]Docs/)
  assert.doesNotMatch(body, /Everything is working/)
})

test("before the first run the page says so, and any other address is a 404", async () => {
  assert.equal((await ask(null, "/")).status, 503)
  assert.equal((await ask(null, "/nothing")).status, 404)
})

test("Discord's check of the address is answered once its signature verifies, and anything else is refused", async () => {
  const send = (body: string, signed = body) =>
    ask(null, "/discord", { method: "POST", body, headers: { "X-Signature-Timestamp": "1797786000", "X-Signature-Ed25519": sign(null, Buffer.from(`1797786000${signed}`), privateKey).toString("hex") } })
  const good = await send('{"type":1}')
  assert.deepEqual([good.status, await good.json()], [200, { type: 1 }])
  assert.equal((await send('{"type":1}', '{"type":2}')).status, 401)
  assert.equal((await ask(null, "/discord", { method: "POST", body: '{"type":1}' })).status, 401)
  assert.equal((await send('{"type":2}')).status, 400)
})
