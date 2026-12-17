// One look at each service, as someone using it would reach it.

export type Service = {
  /** What people call it, which Discord shows. */
  name: string
  /** What isn't possible while it's down, which Discord shows under its name to everyone, whether they need the service or not. */
  down: string
  /** An address that answers a GET only when the service works, such as one that asks its database. */
  url: string
  /** Text the answer has to hold, so a page that loads but shows an error counts as down. */
  contains?: string
}

/** A service's name, and why it's down, or null for one that works, or undefined when its answer tells neither. */
export type Found = { name: string; why: string | null | undefined }

const ANSWER_WITHIN_MS = 10_000
/**
 * Too many requests. A Worker asks from addresses it shares with everyone else's, so GitHub turns some
 * checks away for what other people's Workers asked (measured, 2026-12-17), which says nothing about
 * whether a download works for anyone else.
 */
const TOO_MANY = 429
/** How long a failed check waits before it's tried again, so a blip of a few seconds tells nobody anything. */
const AGAIN_AFTER_MS = 20_000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Checks every service at once, and the ones that failed a second time. */
export async function checkAll(services: Service[], fetch: typeof globalThis.fetch, wait: (ms: number) => Promise<void> = sleep): Promise<Found[]> {
  const first = await Promise.all(services.map((service) => check(service, fetch)))
  if (first.every((why) => why === null)) return services.map(({ name }) => ({ name, why: null }))
  await wait(AGAIN_AFTER_MS)
  return Promise.all(services.map(async (service, i) => ({ name: service.name, why: first[i] === null ? null : await check(service, fetch) })))
}

/** Why a service is down, in the words of what it answered, or null or undefined as in `Found`. */
async function check(service: Service, fetch: typeof globalThis.fetch): Promise<Found["why"]> {
  try {
    // Without no-store, Cloudflare could answer for a service that's down from its cache.
    const answer = await fetch(service.url, { cache: "no-store", headers: { "User-Agent": "status-bot" }, signal: AbortSignal.timeout(ANSWER_WITHIN_MS) })
    const text = await answer.text()
    if (answer.status === TOO_MANY) return undefined
    if (!answer.ok) return `answered ${answer.status}`
    if (service.contains !== undefined && !text.includes(service.contains)) return `answered without \`${service.contains}\``
    return null
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") return `didn't answer within ${ANSWER_WITHIN_MS / 1000}s`
    return `didn't answer: ${error instanceof Error ? error.message : String(error)}`
  }
}
