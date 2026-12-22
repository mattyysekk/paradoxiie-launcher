/* The newest release of a game, from its GitHub repository. A public one needs no sign-in. 1.1: a private one is asked
   for in the name of whoever is signed in (account.ts); the launcher finds out by itself which ones are private. */
import { net } from 'electron'
import type { GameDef, Release } from '../shared/types'
import { AGENT, API, type Asker } from './github'

export class NoRelease extends Error {}
/** a private game, and nobody is signed in */
export class NeedSignIn extends Error {}
/** a private game, and whoever is signed in can't see its repository */
export class NotInvited extends Error {}

/** "v1.40.0" / "1.40.0" → "1.40.0" */
export const clean = (v: string): string => v.trim().replace(/^v/i, '')

/** -1, 0 or 1, comparing 1.9.0 < 1.10.0; anything after a "-" (1.2.0-beta) sorts before the plain version */
export function compare(a: string, b: string): number {
  const split = (v: string): [number[], string] => {
    const [main, pre = ''] = clean(v).split('-', 2)
    return [main.split('.').map((n) => parseInt(n, 10) || 0), pre]
  }
  const [x, xp] = split(a)
  const [y, yp] = split(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d) return d > 0 ? 1 : -1
  }
  if (xp === yp) return 0
  if (!xp) return 1
  if (!yp) return -1
  return xp > yp ? 1 : -1
}

const ask = (path: string, token: string | null = null): Promise<Response> =>
  net.fetch(API + path, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': AGENT, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    cache: 'no-store'
  })
/** in someone's name; a pass GitHub turns down is renewed once (null: nobody is signed in, or not any more) */
async function askAs(path: string, who: Asker): Promise<Response | null> {
  const token = await who.token()
  if (!token) return null
  const res = await ask(path, token)
  if (res.status !== 401) return res
  const next = await who.refused(token)
  return next ? ask(path, next) : null
}

/** out of questions for now: 60 an hour for everyone on the same internet connection, thousands for someone signed in */
const limited = (r: Response): boolean => r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.has('retry-after')))

/** repositories that turned out to be private: from then on they're asked for in the user's name straight away */
const hidden = new Set<string>()

export async function latestRelease(game: GameDef, who: Asker): Promise<Release> {
  const repo = `/repos/${game.repo}`
  const path = `${repo}/releases/latest`
  let res = hidden.has(game.repo) ? null : await ask(path)
  if (res?.status === 404) {
    // nothing released yet, or a private repository: to a stranger GitHub says "not found" for that one altogether
    res = await ask(repo)
    if (res.ok) throw new NoRelease('Nothing released yet.')
    if (res.status === 404) {
      hidden.add(game.repo)
      res = null
    }
  }
  let mine = false
  if (!res || limited(res)) {
    const r = await askAs(path, who)
    if (r && (r.ok || !res)) {
      res = r
      mine = true
    }
  }
  if (!res || (mine && res.status === 404 && !(await askAs(repo, who))?.ok)) {
    // (the next look starts as a stranger again: it may have been made public)
    hidden.delete(game.repo)
    throw res ? new NotInvited('private, not for this account') : new NeedSignIn('private, nobody is signed in')
  }
  if (res.status === 404) throw new NoRelease('Nothing released yet.')
  if (mine && res.status === 403 && !limited(res)) throw new Error('The launcher’s GitHub App isn’t allowed to read this game’s files. It needs “Contents: Read-only”.')
  if (res.status === 403 || res.status === 429) throw new Error('GitHub asked us to slow down. Trying again later.')
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`)
  const r = (await res.json()) as {
    tag_name: string
    name?: string
    body?: string
    published_at?: string
    html_url: string
    assets: { name: string; url: string; browser_download_url: string; size: number }[]
  }
  const re = new RegExp(game.asset, 'i')
  const asset = r.assets.find((a) => re.test(a.name))
  // (a private file's web address only opens in a browser that's signed in: the launcher takes the API's)
  const at = (a?: { url: string; browser_download_url: string }): string | null => (a ? (mine ? a.url : a.browser_download_url) : null)
  return {
    version: clean(r.tag_name),
    tag: r.tag_name,
    notes: r.body ?? '',
    date: r.published_at ?? '',
    url: r.html_url,
    assetUrl: at(asset),
    assetName: asset?.name ?? null,
    size: asset?.size ?? 0,
    packUrl: at(r.assets.find((a) => /\.pack$/i.test(a.name))),
    indexUrl: at(r.assets.find((a) => /\.chunks\.json$/i.test(a.name))),
    locked: mine
  }
}
