# status-bot

A Discord bot that checks your services every 3 minutes, keeps one message in a channel and one web page showing what works, and DMs you when something breaks.
It runs on Cloudflare Workers' free plan, with no server to keep up.

We built it for [Dual Input](https://github.com/dual-input/dualinput), a shared cockpit for MSFS 2024, and [config.ts](config.ts) holds our services.
Use it if it suits you.
We don't support it, and we add only what we need.

## What it does

- **The status message** lists each service with a check mark.
  One that's down gets a red card above the rest, with what people can't do meanwhile and since when.
  The bot edits the same message each time, so the channel notifies nobody.
- **The web page** shows the same, in the visitor's system theme or the one they pick, and asks for itself again each minute.
  It also draws each service's last 90 days, from the bot's first: green, amber for a day with under an hour down, and red for more.
  A gap in the checks counts as neither up nor down: the uptime leaves it out, pointing at its day says how long it was, and a day with no checks at all is gray.
  Dual Input's is at [status.dualinput.app](https://status.dualinput.app).
- **A DM** tells you what went down and what it answered, such as "answered 502", and another, with no sound, says when it came back.
- **A failed check is tried again 20s later**, and a service counts as down only if it fails both times.
- **A gap of more than 10 minutes between runs** is a DM too, since something was wrong with Cloudflare or with the bot.

## What it can't notice

- **Its own end.**
  It tells you about a gap once it runs again, so a bot that never does says nothing, and only "Checked 3 hours ago" under the message shows it.
- **A service that answers "too many requests"**, which the bot takes as no news, since it shares its addresses with other people's Workers.
- **Cloudflare being down**, while it is, since the bot runs there.
- **Discord being down.**
  The checks go on, and the DMs wait until Discord takes them.

## Set it up

You need Node 22.18 or newer, a Cloudflare account, and a Discord server you can add a bot to.

1. Fork or clone this repository, and run `npm install` in it.
2. In Discord's [Developer Portal](https://discord.com/developers/applications), make an application, and copy its application ID.
3. Open this address with your ID in it, and add the bot to your server, where it asks to view channels and send messages:

   ```text
   https://discord.com/oauth2/authorize?client_id=<application ID>&scope=bot&permissions=3072
   ```

4. Make a text channel for the status message.
   In its permissions, turn Send Messages off for @everyone, and on for the bot's role.
5. Put your services in [config.ts](config.ts), with the channel's ID, your own account's, and the application's public key, from its General Information page.
   Discord's Copy ID shows once Developer Mode is on, in its Advanced settings.
6. Name the Worker and its address in [wrangler.jsonc](wrangler.jsonc), an address on a domain your Cloudflare account holds, and run `npm run deploy`, which tests the bot first.
7. On the application's Bot page in the Developer Portal, select Reset Token and copy the token.
   Then give it to the Worker, which takes it from your clipboard in PowerShell:

   ```powershell
   Get-Clipboard | npx wrangler secret put DISCORD_BOT_TOKEN
   ```

8. On the General Information page, set Interactions Endpoint URL to the Worker's address with `/discord` after it, such as `https://status.dualinput.app/discord`.
   The bot has no commands, but Discord lists a bot as online only if it has such an address or holds a connection open.
9. To have every push to `main` deploy itself, through [deploy.yml](.github/workflows/deploy.yml), make a Cloudflare API token through [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_kv_storage%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%5D&accountId=*&zoneId=all&name=status-bot-ci), which fills in what it needs, and add two secrets under your repository's Settings, Secrets and variables, Actions: `CLOUDFLARE_API_TOKEN`, the token, and `CLOUDFLARE_ACCOUNT_ID`, your account's ID.

The message shows up within 3 minutes, or up to 15 after the first deploy, which is how long Cloudflare can take to start a new schedule ([Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)).
If it doesn't, `npx wrangler tail` shows what each run met.

## Change it

`npm test` checks the types and runs the tests, and a push to `main` runs them again and puts the change live.
The icons are the SVGs in [icons/](icons/): after changing one, run `npm run icons`, and the bot uploads it to its application after the next deploy.
Choose an address for each service that fails when the service does: a page that loads while its database is down tells you nothing, so our backend has a `/v1/health` that asks its database.

## License

[MIT](LICENSE), the icons are [Lucide](https://lucide.dev)'s, under [theirs](icons/LICENSE.txt), and the page's font is [Geist](https://vercel.com/font), under [its own](public/geist-LICENSE.txt)
