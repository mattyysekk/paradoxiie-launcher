/* 1.1: signing in with GitHub, for the games whose releases are private.

   A private game sits in a private repository. GitHub only hands its files to people who were invited to it, so the
   launcher has to say who is asking. It does that the way a TV app does ("device flow"): it shows a short code, you
   type it in on github.com, and GitHub gives the launcher a pass in your name. The launcher never sees a password.

   The pass is a small one. It goes through a GitHub App that may only read files, and it only opens repositories
   that the app was installed on AND you can see yourself. It lasts 8 hours; a second one (good for six months, used
   once) gets the next pair. Both are kept in this PC's own encryption (Windows' DPAPI, through Electron), never in
   plain text and never in the log. */
import { app, net, safeStorage } from 'electron'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { Account as View } from '../shared/types'
import { AGENT, API, WEB, type Asker } from './github'
import { log } from './log'

interface Pass {
  login: string
  access: string
  /** when it stops working (0: it doesn't) */
  until: number
  refresh: string | null
}
interface Answer {
  error?: string
  interval?: number
  device_code?: string
  user_code?: string
  verification_uri?: string
  expires_in?: number
  access_token?: string
  refresh_token?: string
}

const file = (): string => join(app.getPath('userData'), 'account.dat')
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function post(path: string, form: Record<string, string>): Promise<Answer> {
  const res = await net.fetch(WEB + path, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': AGENT },
    body: new URLSearchParams(form).toString()
  }).catch(() => {
    throw new Error('Could not reach GitHub. Check your internet and try again.')
  })
  // (GitHub says what's wrong in the answer, mostly with a 200)
  const a = (await res.json().catch(() => ({}))) as Answer
  if (!res.ok && !a.error) throw new Error(`GitHub answered ${res.status}.`)
  return a
}

export interface AccountEvents {
  changed: () => void
  toast: (text: string, tone: 'ok' | 'bad' | 'info') => void
  /** someone signed in or out: what they can see has changed */
  switched: () => void
}

export class Account implements Asker {
  private clientId: string | null = null
  private pass: Pass | null = null
  private pending: View['pending'] = null
  private flow: { stop: boolean } | null = null
  private renewing: Promise<void> | null = null

  constructor(private ev: AccountEvents) {}

  view(): View {
    return { ready: !!this.clientId, login: this.pass?.login ?? null, pending: this.pending }
  }

  setClient(id: string | null): void {
    if (id === this.clientId) return
    this.clientId = id
    this.ev.changed()
  }

  /** the sign-in from last time (after the app is ready: the encryption isn't there before) */
  load(): void {
    // (testing on Linux, where there may be no keyring; on Windows this does nothing)
    if (process.env.PARADOXIIE_ANY_OS) safeStorage.setUsePlainTextEncryption(true)
    try {
      const p = JSON.parse(safeStorage.decryptString(readFileSync(file()))) as Pass
      if (p.login && p.access) this.pass = p
      log('account: signed in as', p.login)
    } catch {
      /* nobody signed in, or it was another PC's or another Windows user's: sign in again */
    }
  }
  private keep(): void {
    try {
      if (!this.pass) return rmSync(file(), { force: true })
      // (no encryption on this PC: signed in until the launcher closes, rather than a pass lying about in a file)
      if (!safeStorage.isEncryptionAvailable()) return log('account: no encryption here, the sign-in is not kept')
      writeFileSync(file() + '.tmp', safeStorage.encryptString(JSON.stringify(this.pass)))
      renameSync(file() + '.tmp', file())
    } catch (err) {
      log('account: could not keep the sign-in', err)
    }
  }

  /** the pass to ask GitHub with, renewed when it's about to run out (null: nobody is signed in) */
  async token(): Promise<string | null> {
    const p = this.pass
    if (!p) return null
    if (p.until && p.until - Date.now() < 10 * 60_000) await this.renew()
    return this.pass?.access ?? null
  }

  /** GitHub turned this pass down (taken back, or run out early): get another one (unless that has just been done) */
  async refused(token: string): Promise<string | null> {
    if (this.pass?.access === token) await this.renew()
    return this.pass?.access ?? null
  }

  private renew(): Promise<void> {
    // (one at a time: the second pass only works once)
    return (this.renewing ??= this.renewNow().finally(() => (this.renewing = null)))
  }
  private async renewNow(): Promise<void> {
    const p = this.pass
    if (!p) return
    if (p.refresh && this.clientId) {
      const a = await post('/login/oauth/access_token', { client_id: this.clientId, grant_type: 'refresh_token', refresh_token: p.refresh })
      // (signed out in the meantime)
      if (this.pass !== p) return
      if (a.access_token) {
        this.pass = { login: p.login, ...this.read(a) }
        this.keep()
        log('account: renewed')
        return
      }
      log('account: could not renew', a.error ?? 'no answer')
    }
    this.pass = null
    this.keep()
    this.ev.toast('Your GitHub sign-in has run out. Sign in again to get updates.', 'info')
    this.ev.changed()
  }
  private read(a: Answer): Omit<Pass, 'login'> {
    return { access: a.access_token!, until: a.expires_in ? Date.now() + a.expires_in * 1000 : 0, refresh: a.refresh_token ?? null }
  }

  /** start a sign-in: the code goes up on the screen, and we ask GitHub every few seconds whether it's been typed in */
  async signIn(): Promise<void> {
    const id = this.clientId
    if (this.flow || !id) return
    const flow = (this.flow = { stop: false })
    try {
      const d = await post('/login/device/code', { client_id: id })
      if (!d.device_code || !d.user_code) throw new Error(words(d.error))
      if (flow.stop) return
      this.pending = { code: d.user_code, url: d.verification_uri || WEB + '/login/device' }
      this.ev.changed()
      const until = Date.now() + (d.expires_in ?? 900) * 1000
      let every = d.interval ?? 5
      for (;;) {
        await wait(every * 1000)
        if (flow.stop) return
        if (Date.now() > until) throw new Error(words('expired_token'))
        const a = await post('/login/oauth/access_token', { client_id: id, device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }).catch(() => null)
        // (the line dropped for a moment, or the code isn't in yet)
        if (flow.stop) return
        if (!a || a.error === 'authorization_pending') continue
        if (a.error === 'slow_down') {
          every = a.interval ?? every + 5
          continue
        }
        if (!a.access_token) throw new Error(words(a.error))
        const got = this.read(a)
        const login = await whoIs(got.access)
        if (flow.stop) return
        this.pass = { login, ...got }
        this.keep()
        log('account: signed in as', this.pass.login)
        this.ev.toast(`Signed in as ${this.pass.login}.`, 'ok')
        break
      }
    } finally {
      if (this.flow === flow) {
        this.flow = null
        this.pending = null
        this.ev.changed()
      }
    }
    this.ev.switched()
  }

  cancel(): void {
    if (this.flow) this.flow.stop = true
    this.flow = null
    this.pending = null
    this.ev.changed()
  }

  signOut(): void {
    this.pass = null
    this.keep()
    this.ev.changed()
    this.ev.switched()
  }
}

async function whoIs(token: string): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      const res = await net.fetch(API + '/user', { headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'User-Agent': AGENT }, cache: 'no-store' })
      const login = ((await res.json()) as { login?: string }).login
      if (res.ok && login) return login
      throw new Error(`GitHub answered ${res.status}.`)
    } catch (err) {
      if (i >= 2) throw err
      await wait(1500)
    }
  }
}

/** GitHub's reason, for a person */
function words(error?: string): string {
  if (error === 'expired_token' || error === 'bad_verification_code') return 'The code ran out. Try again for a new one.'
  if (error === 'access_denied') return 'The sign-in was cancelled on GitHub.'
  if (error === 'device_flow_disabled') return 'Signing in isn’t switched on yet: tick “Enable Device Flow” in the GitHub App’s settings.'
  if (error === 'incorrect_client_credentials' || error === 'not_found' || error === 'Not Found') return 'GitHub doesn’t know this launcher’s sign-in. The client ID in games.json may be wrong.'
  return `GitHub couldn’t sign you in${error ? ` (${error.replace(/_/g, ' ')})` : ''}. Try again in a minute.`
}
