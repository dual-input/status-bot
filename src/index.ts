// The status bot: every 3 minutes, Cloudflare starts this Worker, which checks each service in
// config.ts, sends its owner a DM about each one that broke or came back, and edits its one message
// on Discord to match. Between runs it answers requests for the web page, which shows the same. It
// holds no connection to Discord.

import { config } from "../config.ts"
import { checkAll, type Service } from "./check.ts"
import { Discord } from "./discord.ts"
import { answerDiscord } from "./endpoint.ts"
import { statusMessage } from "./message.ts"
import { type Page, statusPage } from "./page.ts"
import { FIRST, next, type State } from "./state.ts"

export type Config = {
  discord: {
    /** The channel the status message goes in, which the bot needs View Channel and Send Messages in. */
    channel: string
    /** Whose account gets the DMs, who has to share a server with the bot. */
    owner: string
    /** The application's public key, from its General Information page, which Discord's own requests are checked against. */
    publicKey: string
  }
  page: Page
  services: Service[]
}

/** What the Worker is given: the state's store, from wrangler.jsonc, and the bot's token, a secret. */
export type Env = { STATE: Store; DISCORD_BOT_TOKEN: string }

/** The part of a Workers KV namespace the bot uses. */
export type Store = { get(key: string, type: "json"): Promise<unknown>; put(key: string, value: string): Promise<void> }

// The state is in KV rather than D1, Cloudflare's database, so an outage of D1 doesn't stop the bot
// from reporting the services that need D1.
const KEY = "state"

export default {
  async scheduled(_: unknown, env: Env): Promise<void> {
    await run(config, env)
  },
  fetch: (request: Request, env: Env) => answer(config, env, request),
}

/** The web page at `/`, and Discord's checks of the bot's address at `/discord`. */
export async function answer(config: Config, env: Env, request: Request): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (pathname === "/discord" && request.method === "POST") return answerDiscord(request, config.discord.publicKey)
  if (pathname !== "/") return new Response("There's no such page.", { status: 404 })
  const state = await held(env)
  if (state.ran === null) return new Response("Nothing has been checked yet.", { status: 503 })
  return new Response(statusPage(config.page, config.services, { ...state, ran: state.ran }, Date.now()), { headers: { "Content-Type": "text/html; charset=utf-8" } })
}

/** The state the last run left, with the first one's value for anything an older version of the bot didn't keep. */
const held = async (env: Env): Promise<State> => {
  const state = (await env.STATE.get(KEY, "json")) as Partial<State> | null
  return { ...FIRST, ...state, history: { ...FIRST.history, ...state?.history } }
}

/** One run. The tests give it a `fetch` and a `wait` of their own. */
export async function run(config: Config, env: Env, fetch: typeof globalThis.fetch = (...call) => globalThis.fetch(...call), wait?: (ms: number) => Promise<void>): Promise<void> {
  const before = await held(env)
  const found = await checkAll(config.services, fetch, wait)
  const now = Date.now()
  const state = next(before, found, now)
  for (const { name, why } of found) if (why !== null) console.warn(why === undefined ? `${name} turned the check away` : `${name} is down: ${why}`)

  // Discord being down stops neither the checks nor the state: a DM it didn't take stays in
  // `unsent` for the next run, and the next run edits the message anyway.
  const discord = new Discord(env.DISCORD_BOT_TOKEN, fetch)
  const tell = async () => {
    for (const dm of [...state.unsent]) {
      await discord.dm(config.discord.owner, dm)
      state.unsent.shift()
    }
  }
  const show = async () => {
    state.message = await discord.keep(config.discord.channel, state.message, statusMessage(config.services, state, now))
  }
  try {
    state.icons = await discord.useIcons(state.icons)
    // Each on its own, so an owner whose DMs are closed doesn't leave the message as it was.
    for (const done of await Promise.allSettled([tell(), show()])) if (done.status === "rejected") console.error(done.reason)
  } catch (error) {
    console.error("the icons weren't uploaded, so nothing was sent:", error)
  }
  await env.STATE.put(KEY, JSON.stringify(state))
}
