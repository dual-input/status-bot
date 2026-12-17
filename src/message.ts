// The status message: a card for each service that's down, with what people can't do meanwhile, above
// plain text for everything that works. Only the bot posts in its channel, so a card here doesn't
// tell its words from other people's; it makes an outage stand out. The words about each service are
// in config.ts.
//
// An icon is written by its name between colons, such as `:works:`, which src/discord.ts turns into
// the bot's own emoji.

import type { APIContainerComponent, APITextDisplayComponent, RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10"

import type { Service } from "./check.ts"
import { at, lasted, type State } from "./state.ts"

// Discord's numbers for the parts used here. discord-api-types has them as enums, whose values
// would come with the whole package, so only its types are imported.
const TEXT = 10
const CONTAINER = 17
/** Says the message is made of components, which the API asks for on each message that is. */
const IS_COMPONENTS_V2 = 1 << 15

/** The red along the edge of a card. */
const RED = 0xe5534b
/** Small text has a smaller icon, so without this its words start about 3px left of the list's. */
const THIN_SPACE = "\u2009"
/** The room between a name and the icon after it, since an icon sits at its picture's left edge. */
const EN_SPACE = "\u2002"

export function statusMessage(services: Service[], state: State, now: number): RESTPostAPIChannelMessageJSONBody {
  const down = services.filter(({ name }) => state.down[name])
  const working = services.filter(({ name }) => !state.down[name])
  const cards = down.map(
    (s): APIContainerComponent => ({
      type: CONTAINER,
      accent_color: RED,
      components: [text(`### ${s.name}${EN_SPACE}:down:\n${s.down}\n-# ${downSince(state.down[s.name]?.since ?? now, now)}`)],
    }),
  )
  return {
    flags: IS_COMPONENTS_V2,
    components: [
      ...cards,
      // In small gray text, since a white line here runs into the bot's own name, right above it.
      ...(down.length === 0 ? [text("-# Everything is working")] : []),
      ...(working.length > 0 ? [text(working.map(({ name }) => `:works:${name}`).join("\n"))] : []),
      // Discord counts this up by itself, so a bot that has stopped shows as "Checked 3 hours ago".
      text(`-# :checked:${THIN_SPACE}Checked ${at(now, "R")}`),
    ],
    allowed_mentions: { parse: [] },
  }
}

// The bot writes how long it's been, and each run brings it up to date: a time that Discord keeps
// current always reads "14 minutes ago", which "Down since" can't take.
const downSince = (since: number, now: number) => `Down since ${at(since)} · ${lasted(now - since)}`

const text = (content: string): APITextDisplayComponent => ({ type: TEXT, content })
