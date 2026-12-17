// What the bot checks and where it says so. These are Dual Input's, the shared cockpit for MSFS 2024
// the bot was written for, so put your own in their place. None of them is a secret: the bot's
// token is one, and goes in with `npx wrangler secret put DISCORD_BOT_TOKEN`.

import type { Config } from "./src/index.ts"

export const config: Config = {
  discord: {
    // TODO: name the #status channel once it's made.
    channel: "",
    owner: "222839244618596352",
  },
  services: [
    {
      name: "Hosting and joining",
      down: "You can't host or join a session. Sessions already running keep going, but nobody can join them.",
      url: "https://api.dualinput.app/v1/health",
      contains: '"ok":true',
    },
    {
      name: "Relay",
      down: "Nobody can join a session, and crews connected through the relay are cut off. Crews connected directly keep flying.",
      url: "https://fra.relay.dualinput.app/ping",
    },
    {
      name: "Profiles",
      down: "You won't get new or updated profiles. The ones you already have still work.",
      url: "https://profiles.dualinput.app/index.json",
      contains: '"profiles"',
    },
    {
      name: "Downloads and updates",
      down: "You can't download or update Dual Input. The version you have still works.",
      url: "https://github.com/dual-input/dualinput/releases/latest/download/releases.win.json",
      contains: '"Assets"',
    },
    {
      name: "Docs",
      down: "You can't read the docs. Ask us here instead.",
      url: "https://docs.dualinput.app/",
      contains: "Dual Input",
    },
    {
      name: "Submitting profiles",
      down: "You can't submit or approve a profile. Your changes stay on your PC, so try again later.",
      url: "https://bot.dualinput.app/v1/waiting",
      contains: '"waiting"',
    },
  ],
}
