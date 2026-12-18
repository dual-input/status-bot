// What the bot checks and where it says so. These are Dual Input's, the shared cockpit for MSFS 2024
// the bot was written for, so put your own in their place. None of them is a secret: the bot's
// token is one, and goes in with `npx wrangler secret put DISCORD_BOT_TOKEN`.

import type { Config } from "./src/index.ts"

export const config: Config = {
  discord: {
    channel: "1583109558312767489",
    owner: "222839244618596352",
    publicKey: "b77142ab2a31140fd28abddfc7746ec99017e3bb3e5430e40cee95f378eeafc3",
  },
  page: {
    title: "Dual Input Status",
    links: [
      { name: "Docs", url: "https://docs.dualinput.app" },
      { name: "Discord", url: "https://discord.gg/Z8MqaSFczT" },
      { name: "GitHub", url: "https://github.com/dual-input/dualinput" },
    ],
  },
  services: [
    {
      name: "Session server",
      down: "Hosting and joining are currently not possible. Sessions already running keep going.",
      url: "https://api.dualinput.app/v1/health",
      contains: '"ok":true',
    },
    {
      name: "Relay",
      down: "Joining is currently not possible. Crews connected through the relay are disconnected, while crews connected directly keep flying.",
      url: "https://fra.relay.dualinput.app/ping",
    },
    {
      name: "Profiles",
      down: "New and updated profiles are currently not available. Existing ones still work.",
      url: "https://profiles.dualinput.app/index.json",
      contains: '"profiles"',
    },
    {
      name: "Downloads and updates",
      down: "Downloading and updating Dual Input are currently not possible. Installed versions still work.",
      url: "https://github.com/dual-input/dualinput/releases/latest/download/releases.win.json",
      contains: '"Assets"',
    },
    {
      name: "Docs",
      down: "The docs are currently unavailable.",
      url: "https://docs.dualinput.app/",
      contains: "Dual Input",
    },
    {
      name: "Project memory",
      down: "The project memory is currently unavailable.",
      url: "https://memory.dualinput.app/llms.txt",
      contains: "Dual Input's project memory",
    },
    {
      name: "Submission bot",
      down: "Submitting and approving profiles are currently not possible.",
      url: "https://bot.dualinput.app/v1/waiting",
      contains: '"waiting"',
    },
  ],
}
