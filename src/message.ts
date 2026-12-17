// The status message: each service that's down, with what people can't do meanwhile, above the ones
// that work. It carries no words of its own about a service, so each one's are in config.ts.

import type { APIContainerComponent, APITextDisplayComponent, RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10"

import type { Service } from "./check.ts"
import { at, type State } from "./state.ts"

// Discord's numbers for the parts used here. discord-api-types has them as enums, whose values
// would come with the whole package, so only its types are imported.
const TEXT = 10
const SEPARATOR = 14
const CONTAINER = 17
/** Says the message is made of components, which the API asks for on each message that is. */
const IS_COMPONENTS_V2 = 1 << 15

/** The red along the card's edge while anything is down. */
const RED = 0xda373c

export function statusMessage(services: Service[], state: State, now: number): RESTPostAPIChannelMessageJSONBody {
  const down = services.filter(({ name }) => state.down[name])
  const working = services.filter(({ name }) => !state.down[name])
  const parts: APIContainerComponent["components"] = down.map((s) => text(`### ❌ ${s.name}\n${s.down}\n-# Down since ${at(state.down[s.name]?.since ?? now)}`))
  if (down.length === 0) parts.push(text("### Everything is working"))
  else if (working.length > 0) parts.push({ type: SEPARATOR })
  if (working.length > 0) parts.push(text(working.map(({ name }) => `✅ ${name}`).join("\n")))
  // Discord counts this up by itself, so a bot that has stopped shows as "Checked 3 hours ago".
  parts.push(text(`-# Checked ${at(now, "R")}`))
  return {
    flags: IS_COMPONENTS_V2,
    components: [{ type: CONTAINER, components: parts, ...(down.length > 0 ? { accent_color: RED } : {}) }],
    allowed_mentions: { parse: [] },
  }
}

const text = (content: string): APITextDisplayComponent => ({ type: TEXT, content })
