// The calls to Discord, as the bot: keeping the one status message, and a DM to the owner.

import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10"

import type { Dm } from "./state.ts"

const API = "https://discord.com/api/v10"
/** Discord's error code for a message that's been deleted (https://docs.discord.com/developers/topics/opcodes-and-status-codes). */
const UNKNOWN_MESSAGE = 10008
/** A message that makes no sound and no push. */
const SUPPRESS_NOTIFICATIONS = 1 << 12

export class Discord {
  private readonly token: string
  private readonly fetch: typeof globalThis.fetch

  constructor(token: string, fetch: typeof globalThis.fetch) {
    this.token = token
    this.fetch = fetch
  }

  /** Edits the message `id` in the channel, or posts a new one if there's none or someone deleted it, and gives its ID. */
  async keep(channel: string, id: string | null, message: RESTPostAPIChannelMessageJSONBody): Promise<string> {
    if (id !== null) {
      const edited = await this.call("PATCH", `/channels/${channel}/messages/${id}`, message)
      if (edited.status === 200) return id
      if (edited.status !== 404 || edited.body.code !== UNKNOWN_MESSAGE) throw refused(edited)
    }
    const posted = await this.call("POST", `/channels/${channel}/messages`, message)
    if (posted.status !== 200) throw refused(posted)
    return String(posted.body.id)
  }

  /** Sends a DM, which Discord takes only for someone who shares a server with the bot. */
  async dm(user: string, { text, silent }: Dm): Promise<void> {
    const opened = await this.call("POST", "/users/@me/channels", { recipient_id: user })
    if (opened.status !== 200) throw refused(opened)
    const sent = await this.call("POST", `/channels/${opened.body.id}/messages`, { content: text, flags: silent ? SUPPRESS_NOTIFICATIONS : 0 })
    if (sent.status !== 200) throw refused(sent)
  }

  private async call(method: string, route: string, body: unknown): Promise<Answer> {
    const answer = await this.fetch(`${API}${route}`, {
      method,
      // The form Discord asks a bot's User-Agent to take (https://docs.discord.com/developers/reference#user-agent).
      headers: { Authorization: `Bot ${this.token}`, "Content-Type": "application/json", "User-Agent": "DiscordBot (https://github.com/dual-input/status-bot, 1)" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    const text = await answer.text()
    // An outage of Discord's answers with a page of HTML.
    return { call: `${method} ${route}`, status: answer.status, body: text.startsWith("{") ? JSON.parse(text) : { text } }
  }
}

type Answer = { call: string; status: number; body: Record<string, unknown> }

const refused = ({ call, status, body }: Answer) => new Error(`Discord answered ${status} to ${call}: ${JSON.stringify(body).slice(0, 500)}`)
