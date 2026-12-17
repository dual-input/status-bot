// The calls to Discord, as the bot: its icons, the one status message, and a DM to the owner.

import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10"

import { PICTURES } from "./pictures.ts"
import type { Dm } from "./state.ts"

const API = "https://discord.com/api/v10"
/** Discord's error code for a message that's been deleted (https://docs.discord.com/developers/topics/opcodes-and-status-codes). */
const UNKNOWN_MESSAGE = 10008
/** A message that makes no sound and no push. */
const SUPPRESS_NOTIFICATIONS = 1 << 12

type Icon = keyof typeof PICTURES
/** Each icon as message text writes the bot's own emoji, such as `<:works_1a2b3c4d:123>`. */
export type Icons = Record<Icon, string>

export class Discord {
  private readonly token: string
  private readonly fetch: typeof globalThis.fetch
  private icons: Icons | null = null

  constructor(token: string, fetch: typeof globalThis.fetch) {
    this.token = token
    this.fetch = fetch
  }

  /**
   * Gives every later call its icons, `held` if those are the ones in src/pictures.ts, and otherwise
   * the application's own emoji, each uploaded if it lacks it. So a new bot needs no emoji made by
   * hand, and a redrawn icon shows after the next deploy.
   */
  async useIcons(held: Icons | null): Promise<Icons> {
    const pictures = Object.entries(PICTURES) as [Icon, { name: string; png: string }][]
    if (held && pictures.every(([key, { name }]) => held[key]?.includes(name))) return (this.icons = held)
    const app = (await this.call("GET", "/applications/@me")).id
    const { items } = (await this.call("GET", `/applications/${app}/emojis`)) as { items: { id: string; name: string }[] }
    const icons: Partial<Icons> = {}
    for (const [key, { name, png }] of pictures) {
      const emoji = items.find((e) => e.name === name) ?? (await this.call("POST", `/applications/${app}/emojis`, { name, image: `data:image/png;base64,${png}` }))
      icons[key] = `<:${name}:${emoji.id}>`
    }
    return (this.icons = icons as Icons)
  }

  /** Edits the message `id` in the channel, or posts a new one if there's none or someone deleted it, and gives its ID. */
  async keep(channel: string, id: string | null, message: RESTPostAPIChannelMessageJSONBody): Promise<string> {
    if (id !== null) {
      try {
        await this.call("PATCH", `/channels/${channel}/messages/${id}`, message)
        return id
      } catch (error) {
        if (!(error instanceof Refused) || error.code !== UNKNOWN_MESSAGE) throw error
      }
    }
    return String((await this.call("POST", `/channels/${channel}/messages`, message)).id)
  }

  /** Sends a DM, which Discord takes only for someone who shares a server with the bot. */
  async dm(user: string, { text, silent }: Dm): Promise<void> {
    const { id } = await this.call("POST", "/users/@me/channels", { recipient_id: user })
    await this.call("POST", `/channels/${id}/messages`, { content: text, flags: silent ? SUPPRESS_NOTIFICATIONS : 0 })
  }

  private async call(method: string, route: string, body?: unknown): Promise<Record<string, unknown>> {
    const answer = await this.fetch(`${API}${route}`, {
      method,
      // The form Discord asks a bot's User-Agent to take (https://docs.discord.com/developers/reference#user-agent).
      headers: { Authorization: `Bot ${this.token}`, "Content-Type": "application/json", "User-Agent": "DiscordBot (https://github.com/dual-input/status-bot, 1)" },
      body: body === undefined ? undefined : JSON.stringify(body).replace(/:([a-z]+):/g, (written, name: string) => this.icons?.[name as Icon] ?? written),
      signal: AbortSignal.timeout(10_000),
    })
    const text = await answer.text()
    if (!answer.ok) throw new Refused(`${method} ${route}`, answer.status, text)
    return JSON.parse(text) as Record<string, unknown>
  }
}

/** Discord's refusal of a call, with its own error, such as `{"code": 10008}`, or the page of HTML an outage answers with. */
class Refused extends Error {
  readonly code: unknown
  constructor(call: string, status: number, text: string) {
    super(`Discord answered ${status} to ${call}: ${text.slice(0, 500)}`)
    this.code = text.startsWith("{") ? (JSON.parse(text) as { code?: unknown }).code : undefined
  }
}
