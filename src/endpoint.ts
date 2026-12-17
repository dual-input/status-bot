// The address Discord would send the bot's commands and button presses to. The bot has neither, and
// only answers Discord's checks of the address: Discord lists a bot as online when it has one, where a
// bot that holds no connection is otherwise offline (documented, BOT_HTTP_INTERACTIONS,
// https://docs.discord.com/developers/resources/user#user-object-user-flags).

/** Discord's number for a check of the address, and for the answer it wants. */
const PING = 1

/**
 * The answer to a request of Discord's, which signs the timestamp header followed by the body with the
 * application's key. Discord takes the address only if a request with a bad signature gets a 401, and
 * goes on sending such requests now and then.
 */
export async function answerDiscord(request: Request, publicKey: string): Promise<Response> {
  const body = await request.text()
  const signed = new TextEncoder().encode((request.headers.get("X-Signature-Timestamp") ?? "") + body)
  try {
    const key = await crypto.subtle.importKey("raw", unhex(publicKey), { name: "Ed25519" }, false, ["verify"])
    if (!(await crypto.subtle.verify({ name: "Ed25519" }, key, unhex(request.headers.get("X-Signature-Ed25519") ?? ""), signed))) return refused()
  } catch {
    // A signature of the wrong length fails here rather than above.
    return refused()
  }
  if ((JSON.parse(body) as { type?: unknown }).type === PING) return Response.json({ type: PING })
  return new Response("the bot has no commands", { status: 400 })
}

const refused = () => new Response("the signature didn't verify", { status: 401 })

const unhex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16))
