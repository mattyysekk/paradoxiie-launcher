import { net } from 'electron'
import { createWriteStream, mkdirSync, rmSync } from 'fs'
import { dirname } from 'path'
import { AGENT, API } from './github'

/** 1.1: where a file is: a plain web address, or (locked) a private release's, at GitHub's API, for people signed in */
export interface Source {
  url: string
  locked: boolean
}
let tokenOf: () => Promise<string | null> = async () => null
/** where the sign-in comes from (index.ts) */
export const setTokens = (f: () => Promise<string | null>): void => void (tokenOf = f)

interface Place {
  url: string
  headers: Record<string, string>
}
/**
 * Ask GitHub for a private file. It answers with a redirect to a storage address that opens by itself for a few
 * minutes: we stop there and take the address, so the sign-in is only ever sent to GitHub. (It may also send the file
 * straight away: then it's fetched from there, signed in.)
 */
function locate(url: string, token: string): Promise<Place> {
  if (!url.startsWith(API + '/')) return Promise.reject(new Error('That file is not at GitHub.'))
  const mine = { Accept: 'application/octet-stream', Authorization: `Bearer ${token}` }
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: 'manual', cache: 'no-store' })
    for (const [k, v] of Object.entries({ ...mine, 'User-Agent': AGENT })) req.setHeader(k, v)
    let done = false
    const end = (f: () => void): void => {
      if (done) return
      done = true
      f()
      req.abort()
    }
    req.on('redirect', (_status, _method, to) => end(() => resolve({ url: to, headers: {} })))
    req.on('response', (res) =>
      end(() =>
        res.statusCode === 200
          ? resolve({ url, headers: mine })
          : reject(new Error(res.statusCode === 404 || res.statusCode === 403 ? 'GitHub won’t give this file to your account.' : `The download failed (HTTP ${res.statusCode}).`))
      )
    )
    // (stopping the request ourselves ends in an error too: that one doesn't count)
    req.on('error', (err) => end(() => reject(err)))
    req.end()
  })
}

/** the addresses we were given lately (an update by pieces asks for many parts of one file) */
const places = new Map<string, { at: number; place: Promise<Place> }>()
async function placeOf(src: Source, fresh = false): Promise<Place> {
  if (!src.locked) return { url: src.url, headers: {} }
  const known = places.get(src.url)
  if (known && !fresh && Date.now() - known.at < 3 * 60_000) return known.place
  const place = tokenOf().then((t) => {
    if (!t) throw new Error('Sign in with GitHub first.')
    return locate(src.url, t)
  })
  places.set(src.url, { at: Date.now(), place })
  place.catch(() => places.delete(src.url))
  return place
}
async function get(src: Source, headers: Record<string, string>, signal?: AbortSignal): Promise<Response> {
  const from = async (fresh: boolean): Promise<Response> => {
    const p = await placeOf(src, fresh)
    return net.fetch(p.url, { headers: { ...headers, ...p.headers, 'User-Agent': AGENT }, signal })
  }
  const res = await from(false)
  // a private file's address has run out: ask for a new one, once
  if (!src.locked || res.ok) return res
  await res.body?.cancel().catch(() => undefined)
  return from(true)
}

/** Download a file, reporting progress (bytes so far, total or 0). Throws on failure, leaving no part file. */
export async function download(src: Source, file: string, progress: (got: number, total: number) => void, signal?: AbortSignal): Promise<void> {
  mkdirSync(dirname(file), { recursive: true })
  const res = await get(src, {}, signal)
  if (!res.ok || !res.body) throw new Error(`The download failed (HTTP ${res.status}).`)
  const total = Number(res.headers.get('content-length')) || 0
  const out = createWriteStream(file)
  let got = 0
  let last = 0
  try {
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      got += value.byteLength
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
      const now = Date.now()
      if (now - last > 120) {
        last = now
        progress(got, total)
      }
    }
    progress(got, total)
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
    if (total && got !== total) throw new Error('The download was cut off. Try again.')
  } catch (err) {
    out.destroy()
    rmSync(file, { force: true })
    throw err
  }
}

/** one range of a file (bytes start..end, both included); the server must answer with just that part */
export async function getRange(src: Source, start: number, end: number, signal?: AbortSignal): Promise<Buffer> {
  const res = await get(src, { Range: `bytes=${start}-${end}` }, signal)
  if (res.status !== 206) {
    await res.body?.cancel().catch(() => undefined)
    throw new Error(`the server would not send part of the file (HTTP ${res.status})`)
  }
  return Buffer.from(await res.arrayBuffer())
}

/** a small JSON file */
export async function getJson<T>(src: Source, signal?: AbortSignal): Promise<T> {
  const res = await get(src, {}, signal)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}
