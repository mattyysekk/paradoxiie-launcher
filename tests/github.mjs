/* A stand-in for GitHub, for testing the launcher's sign-in: github.com's device flow, the bits of api.github.com the
   launcher uses, and the storage that private files are really served from (its own server: it refuses requests that
   carry a sign-in, so a pass sent to the wrong place fails the test). It keeps GitHub's rules: a second pass works
   once, a private repository doesn't exist to a stranger, and an app only sees the repositories it's installed on. */
import { createServer } from 'http'
import { randomBytes } from 'crypto'

const id = (n = 12) => randomBytes(n).toString('hex')

export async function pretendGitHub(clientId) {
  const s = {
    clientId,
    /** "owner/name" → { private, installed, invited: Set, release: { version, notes, files: { name: Buffer } } | null } */
    repos: {},
    /** what was asked for, to check afterwards */
    seen: { api: [], storage: [], polls: 0, renewals: 0, wrong: [] },
    /** the sign-in under way */
    device: null,
    /** seconds between two questions, seconds a code lasts, how many requests a storage address is good for */
    interval: 1,
    codeLasts: 900,
    linkUses: 1e9,
    slowOnce: false,
    /** everyone on this internet connection together has used up the 60 questions an hour a stranger gets */
    usedUp: false,
    passes: new Map(),
    seconds: new Map(),
    files: new Map(),
    links: new Map()
  }
  const give = (login) => {
    const access = 'ghu_' + id()
    const second = 'ghr_' + id()
    s.passes.set(access, login)
    s.seconds.set(second, login)
    return { access_token: access, expires_in: 28800, refresh_token: second, refresh_token_expires_in: 15897600, token_type: 'bearer', scope: '' }
  }
  /** as the person on github.com: authorize (or refuse) the code on the screen */
  s.authorize = (login) => void (s.device.as = login)
  s.refuse = () => void (s.device.refused = true)
  /** the 8 hours are over / the sign-in was taken back altogether */
  s.runOut = () => s.passes.clear()
  s.takeBack = () => (s.passes.clear(), s.seconds.clear())

  const body = (req) => new Promise((r) => { let t = ''; req.on('data', (d) => (t += d)); req.on('end', () => r(new URLSearchParams(t))) })
  const listen = (fn) => new Promise((r) => { const h = createServer((q, a) => void Promise.resolve(fn(q, a)).catch((e) => (s.seen.wrong.push(String(e)), a.writeHead(500), a.end()))); h.listen(0, '127.0.0.1', () => r({ h, at: `http://127.0.0.1:${h.address().port}` })) })
  const json = (a, code, o, head = {}) => (a.writeHead(code, { 'content-type': 'application/json', ...head }), a.end(JSON.stringify(o)))

  const web = await listen(async (q, a) => {
    const f = await body(q)
    if (q.method !== 'POST' || !/json/.test(q.headers.accept ?? '')) return json(a, 404, {})
    if (f.get('client_id') !== s.clientId) return json(a, 404, { error: 'Not Found' })
    if (f.has('client_secret')) s.seen.wrong.push('a client secret was sent')
    if (q.url === '/login/device/code') {
      const c = randomBytes(4).toString('hex').toUpperCase()
      s.device = { device_code: id(20), user_code: c.slice(0, 4) + '-' + c.slice(4), at: Date.now(), last: 0 }
      return json(a, 200, { device_code: s.device.device_code, user_code: s.device.user_code, verification_uri: web.at + '/login/device', expires_in: s.codeLasts, interval: s.interval })
    }
    if (q.url !== '/login/oauth/access_token') return json(a, 404, {})
    if (f.get('grant_type') === 'refresh_token') {
      const login = s.seconds.get(f.get('refresh_token'))
      s.seconds.delete(f.get('refresh_token'))
      s.seen.renewals++
      return json(a, 200, login ? give(login) : { error: 'bad_refresh_token' })
    }
    const d = s.device
    s.seen.polls++
    if (f.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:device_code') return json(a, 200, { error: 'unsupported_grant_type' })
    if (!d || f.get('device_code') !== d.device_code) return json(a, 200, { error: 'incorrect_device_code' })
    if (Date.now() - d.last < s.interval * 1000 - 50) s.seen.wrong.push('asked again too soon')
    d.last = Date.now()
    if (Date.now() - d.at > s.codeLasts * 1000) return json(a, 200, { error: 'expired_token' })
    if (s.slowOnce) return (s.slowOnce = false), (s.interval += 1), json(a, 200, { error: 'slow_down', interval: s.interval })
    if (d.refused) return json(a, 200, { error: 'access_denied' })
    if (!d.as) return json(a, 200, { error: 'authorization_pending' })
    s.device = null
    return json(a, 200, give(d.as))
  })

  const storage = await listen((q, a) => {
    const u = new URL(q.url, 'http://x')
    const link = s.links.get(u.searchParams.get('sig'))
    s.seen.storage.push({ range: q.headers.range ?? null, auth: q.headers.authorization ?? null })
    if (q.headers.authorization) return a.writeHead(400), a.end()
    if (!link || link.left-- <= 0) return a.writeHead(403), a.end()
    const r = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range ?? '')
    if (!r) return a.writeHead(200, { 'content-length': link.data.length }), a.end(link.data)
    const part = link.data.subarray(+r[1], +r[2] + 1)
    a.writeHead(206, { 'content-length': part.length, 'content-range': `bytes ${r[1]}-${r[2]}/${link.data.length}` })
    a.end(part)
  })
  const sign = (data) => {
    const sig = id()
    s.links.set(sig, { data, left: s.linkUses })
    return `${storage.at}/file?sig=${sig}`
  }

  const api = await listen((q, a) => {
    const pass = /^Bearer (.+)$/.exec(q.headers.authorization ?? '')?.[1]
    s.seen.api.push({ url: q.url, signed: !!pass })
    const login = pass ? s.passes.get(pass) : null
    if (pass && !login) return json(a, 401, { message: 'Bad credentials' })
    if (!pass && s.usedUp) return json(a, 403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' })
    if (q.url === '/user') return login ? json(a, 200, { login }) : json(a, 401, { message: 'Requires authentication' })
    const m = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(q.url)
    const repo = m && s.repos[m[1]]
    const mine = repo && (!repo.private || (login && repo.installed && (repo.invited.has(login) || m[1].startsWith(login + '/'))))
    if (!mine) return json(a, 404, { message: 'Not Found' })
    if (!m[2]) return json(a, 200, { full_name: m[1], private: repo.private })
    const rel = repo.release
    if (m[2] === '/releases/latest') {
      if (!rel) return json(a, 404, { message: 'Not Found' })
      return json(a, 200, {
        tag_name: 'v' + rel.version,
        body: rel.notes,
        published_at: '2026-12-22T12:00:00Z',
        html_url: `https://github.com/${m[1]}/releases/tag/v${rel.version}`,
        assets: Object.entries(rel.files).map(([name, data], i) => ({
          name,
          size: data.length,
          url: `${api.at}/repos/${m[1]}/releases/assets/${rel.version.replace(/\D/g, '')}${i}`,
          // (a private file's web address: a "not found" page for anyone who isn't signed in to the website)
          browser_download_url: repo.private ? `${web.at}/${m[1]}/releases/download/v${rel.version}/${name}` : sign(data)
        }))
      })
    }
    const as = /^\/releases\/assets\/(\d+)$/.exec(m[2])
    const data = as && rel && Object.values(rel.files)[+as[1].slice(rel.version.replace(/\D/g, '').length)]
    if (!data) return json(a, 404, { message: 'Not Found' })
    if (q.headers.accept !== 'application/octet-stream') return json(a, 200, {})
    a.writeHead(302, { location: sign(data) })
    a.end()
  })

  s.env = { PARADOXIIE_GITHUB: web.at, PARADOXIIE_API: api.at }
  s.web = web.at
  s.close = () => [web, storage, api].forEach((x) => (x.h.closeAllConnections(), x.h.close()))
  return s
}
