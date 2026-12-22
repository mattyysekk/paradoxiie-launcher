/* 1.1: signing in with GitHub, against a stand-in (github.mjs), in the real launcher window on a virtual screen:

     npm run build && NODE_PATH=$(npm root -g) xvfb-run -a node tests/signin.mjs [folder for pictures]

   Needs playwright (npm i -g playwright), zip, and the games' packer (PACK=…/pack.mjs, or a releases repository next to
   this one) for the small updates. */
import { execFileSync } from 'child_process'
import { createRequire } from 'module'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import { randomBytes } from 'crypto'
import { dirname, join, resolve } from 'path'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { pretendGitHub } from './github.mjs'

const { _electron } = createRequire(import.meta.url)('playwright')
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACK = process.env.PACK || resolve(ROOT, '../enemy-skies-releases/.github/paradoxiie/pack.mjs')
const PICS = process.argv[2]
const T = mkdtempSync(join(tmpdir(), 'paradoxiie-'))
const CLIENT = 'Iv23liPretendClient0'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

let bad = 0
const ok = (what, yes, more = '') => {
  if (!yes) bad++
  console.log(yes ? 'ok  ' : 'FAIL', what, yes ? '' : more)
}

// ---------- two versions of a small game: a program and 6 MB of data, a little of it changed
const core = randomBytes(6 << 20)
function build(name, version, change) {
  const dir = join(T, 'build', name, version)
  mkdirSync(dir, { recursive: true })
  const data = Buffer.from(core)
  if (change) for (const at of [1, 3, 5]) randomBytes(3000).copy(data, at << 20)
  writeFileSync(join(dir, 'Game.x86_64'), `#!/bin/sh\nsleep 1\n# ${name} ${version}\n`, { mode: 0o755 })
  writeFileSync(join(dir, 'game.pck'), data)
  const at = join(T, 'build', name, `${name}-${version}-windows`)
  execFileSync('zip', ['-qr', at + '.zip', '.'], { cwd: dir })
  execFileSync('node', [PACK, dir, at])
  const files = {}
  for (const end of ['.zip', '.pack', '.chunks.json']) files[`${name}-${version}-windows${end}`] = readFileSync(at + end)
  return { version, notes: `## What's new\n- ${name} ${version}`, files, data }
}
const one = build('secret', '1.0.0', false)
const two = build('secret', '1.1.0', true)
const free = build('open', '2.0.0', false)

const hub = await pretendGitHub(CLIENT)
hub.repos = {
  'matt/secret-releases': { private: true, installed: true, invited: new Set(), release: one },
  'matt/open-releases': { private: false, installed: false, invited: new Set(), release: free },
  'matt/empty-releases': { private: false, installed: false, invited: new Set(), release: null }
}
const secret = hub.repos['matt/secret-releases']
const catalog = join(T, 'games.json')
const game = (id, name, accent, art) => ({ id, name, tagline: 'A game for testing.', accent, art, repo: `matt/${id}-releases`, kind: 'zip', asset: 'windows\\.zip$' })
const list = (signIn) => writeFileSync(catalog, JSON.stringify({ ...(signIn ? { signIn: { clientId: CLIENT } } : {}), games: [game('secret', 'Secret Game', '#ffb000', 'hullbreak'), game('open', 'Open Game', '#8fd6ff', 'skies'), game('empty', 'Empty Game', '#3ee08f', 'mtf')] }))
const DATA = join(T, 'config')
const GAMES = join(T, 'games')

// ---------- the launcher
let app, page
async function start() {
  app = await _electron.launch({
    executablePath: join(ROOT, 'node_modules/electron/dist/electron'),
    args: [ROOT, '--no-sandbox'],
    env: { ...process.env, ...hub.env, XDG_CONFIG_HOME: DATA, PARADOXIIE_CATALOG: catalog, PARADOXIIE_GAMES: GAMES, PARADOXIIE_ANY_OS: '1', PARADOXIIE_NO_SELF_UPDATE: '1' }
  })
  page = await app.firstWindow()
  page.on('pageerror', (e) => ok('no errors in the window', false, String(e)))
  await app.evaluate(({ shell }) => {
    globalThis.opened = []
    shell.openExternal = async (u) => void globalThis.opened.push(u)
  })
  await page.waitForSelector('.rail .entry')
}
const opened = () => app.evaluate(() => globalThis.opened.splice(0))
const state = () => page.evaluate(() => window.api.state())
const rail = (name) => page.locator('.rail .entry', { hasText: name }).locator('.st').innerText()
const big = () => page.locator('.actions .btn.big').innerText()
const until = async (what, f, ms = 15000) => {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    last = await f().catch((e) => String(e))
    if (last === true) return ok(what, true)
    await wait(100)
  }
  ok(what, false, `(last: ${JSON.stringify(last)}; ${await page.locator('.app').innerText().catch(() => '')})`)
}
const toast = (words) => until(`says "${words}"`, async () => (await page.locator('.toast').allInnerTexts()).some((t) => t.includes(words)))
const pic = async (name) => {
  if (!PICS) return
  mkdirSync(PICS, { recursive: true })
  await wait(900)
  await page.screenshot({ path: join(PICS, name + '.png') })
}
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(d, f.name)) : f.isFile() ? [join(d, f.name)] : [])) : [])

try {
  console.log('\nA. private, and signing in not switched on yet')
  list(false)
  await start()
  await until('the private game says so', async () => (await rail('Secret Game')) === 'Private for now')
  ok('the public one can be installed', (await rail('Open Game')) === 'Not installed' && !!(await state()).games[1].latest)
  await until('one without a release is coming soon', async () => (await rail('Empty Game')) === 'Coming soon')
  ok('no sign-in on offer', (await page.locator('.rail .entry', { hasText: 'Sign in' }).count()) === 0)

  console.log('\nB. switched on (games.json): sign in, but not invited yet')
  list(true)
  await page.evaluate(() => window.api.check())
  await until('it asks to sign in', async () => (await rail('Secret Game')) === 'Sign in to install' && (await big()) === 'Sign in to install')
  await pic('1-sign-in-to-install')
  await page.locator('.actions .btn.big').click()
  await until('the code is up', async () => (await page.locator('.signin .code').innerText()) === hub.device?.user_code)
  await pic('2-code')
  await page.locator('.signin .btn.big').click()
  await until('GitHub’s page opens', async () => (await opened())[0] === hub.web + '/login/device')
  ok('the code is on the clipboard', (await app.evaluate(({ clipboard }) => clipboard.readText())) === hub.device.user_code)
  await pic('3-waiting')
  hub.slowOnce = true
  await wait(2500)
  ok('it waits while nobody has typed the code in', (await page.locator('.signin').count()) === 1 && hub.seen.polls >= 2)
  hub.authorize('friend')
  await toast('Signed in as friend.')
  ok('the box closes by itself', (await page.locator('.signin').count()) === 0)
  await until('not invited yet', async () => (await rail('Secret Game')) === 'Not invited yet' && (await page.locator('.gate').innerText()).includes('friend'))
  await pic('4-not-invited')
  await page.locator('.gate .btn', { hasText: 'Open the invitation' }).click()
  await until('the invitation’s page', async () => (await opened())[0] === 'https://github.com/matt/secret-releases/invitations')

  console.log('\nC. invited: install')
  secret.invited.add('friend')
  await page.locator('.gate .btn', { hasText: 'Check again' }).click()
  await until('it can be installed', async () => (await big()).startsWith('Install'))
  hub.seen.storage.length = hub.seen.api.length = 0
  await page.locator('.actions .btn.big').click()
  await toast('Secret Game 1.0.0 is installed.')
  ok('the files are right', readFileSync(join(GAMES, 'secret/game.pck')).equals(one.data))
  ok('the file was asked for signed in', hub.seen.api.some((r) => r.url.includes('/releases/assets/') && r.signed))
  ok('the storage never saw the sign-in', hub.seen.storage.length > 0 && hub.seen.storage.every((r) => !r.auth))
  await pic('5-installed')
  hub.seen.api.length = 0
  await page.evaluate(() => window.api.check())
  ok('a known private game costs one request', hub.seen.api.filter((r) => r.url.includes('secret')).length === 1, JSON.stringify(hub.seen.api))

  console.log('\nD. eight hours later: a new version, downloaded in pieces, and the storage’s addresses run out half way')
  hub.runOut()
  secret.release = two
  hub.linkUses = 2
  hub.seen.storage.length = 0
  await page.evaluate(() => window.api.check())
  await toast('Secret Game updated to 1.1.0 automatically')
  ok('only what changed was downloaded', (await page.locator('.toast').allInnerTexts()).some((t) => t.includes('only what changed')), JSON.stringify(await page.locator('.toast').allInnerTexts()))
  ok('the files are right', readFileSync(join(GAMES, 'secret/game.pck')).equals(two.data))
  ok('in ranges, never with the sign-in', hub.seen.storage.some((r) => r.range) && hub.seen.storage.every((r) => !r.auth), JSON.stringify(hub.seen.storage))
  ok('the pass was renewed, once', hub.seen.renewals === 1, String(hub.seen.renewals))
  hub.linkUses = 1e9

  console.log('\nE. closed and opened again: still signed in, and the pass is nowhere in plain text')
  await app.close()
  await start()
  await until('up to date', async () => (await rail('Secret Game')) === '1.1.0 · up to date')
  ok('still signed in', (await state()).account.login === 'friend')
  const files = walk(DATA)
  ok('kept, encrypted', files.some((f) => f.endsWith('account.dat')) && !files.some((f) => /gh[ur]_/.test(readFileSync(f, 'latin1'))), files.filter((f) => /gh[ur]_/.test(readFileSync(f, 'latin1'))).join(' '))
  await page.locator('.rail .entry', { hasText: 'Settings' }).click()
  await pic('6-settings')

  console.log('\nF. signed out: the installed copy still plays; cancelling, refusing and letting the code run out')
  await page.locator('.settings .btn', { hasText: 'Sign out' }).click()
  await page.locator('.rail .entry', { hasText: 'Secret Game' }).click()
  await until('updates need the sign-in', async () => (await rail('Secret Game')) === 'Sign in for updates')
  ok('it plays all the same', (await big()) === 'Play' && (await page.locator('.actions .btn.big').isEnabled()))
  ok('nothing is kept', !walk(DATA).some((f) => f.endsWith('account.dat')))
  await pic('7-signed-out')
  await page.locator('.gate .btn', { hasText: 'Sign in with GitHub' }).click()
  await until('a code', async () => /^\w{4}-\w{4}$/.test(await page.locator('.signin .code').innerText()))
  await page.keyboard.press('Escape')
  await until('Escape cancels', async () => (await page.locator('.signin').count()) === 0 && (await state()).account.pending === null)
  await page.locator('.rail .entry', { hasText: 'Sign in' }).last().click()
  await until('and again: a new code', async () => (await page.locator('.signin .code').innerText()) === hub.device?.user_code)
  hub.refuse()
  await toast('The sign-in was cancelled on GitHub.')
  ok('the box is gone', (await page.locator('.signin').count()) === 0)
  hub.codeLasts = 2
  await page.locator('.gate .btn', { hasText: 'Sign in with GitHub' }).click()
  await toast('The code ran out.')
  hub.codeLasts = 900

  console.log('\nG. the sign-in taken back on GitHub; no longer invited; the owner without the app on the repository')
  const signIn = async (as) => {
    await page.locator('.gate .btn', { hasText: 'Sign in with GitHub' }).click()
    await until(`a code for ${as}`, async () => (await page.locator('.signin .code').innerText()) === hub.device?.user_code)
    hub.authorize(as)
    await until(`${as} is in`, async () => (await state()).account.login === as)
  }
  await signIn('friend')
  await until('up to date', async () => (await rail('Secret Game')) === '1.1.0 · up to date')
  secret.invited.delete('friend')
  await page.evaluate(() => window.api.check())
  await until('not invited any more, and it still plays', async () => (await rail('Secret Game')) === 'Not invited yet' && (await big()) === 'Play')
  hub.takeBack()
  await page.evaluate(() => window.api.check())
  await toast('Your GitHub sign-in has run out.')
  await until('signed out', async () => (await rail('Secret Game')) === 'Sign in for updates' && (await state()).account.login === null)
  secret.installed = false
  await signIn('matt')
  await until('his own, not connected', async () => (await rail('Secret Game')) === 'Not connected yet' && (await page.locator('.gate').innerText()).includes('isn’t installed on secret-releases'))
  await pic('8-owner')
  secret.installed = true
  await page.locator('.gate .btn', { hasText: 'Check again' }).click()
  await until('connected', async () => (await rail('Secret Game')) === '1.1.0 · up to date')

  console.log('\nH. another game made private while the launcher runs')
  hub.repos['matt/open-releases'].private = true
  await page.evaluate(() => window.api.check())
  await until('the launcher notices by itself', async () => (await rail('Open Game')) === 'Not connected yet')
  hub.repos['matt/open-releases'].installed = true
  await page.evaluate(() => window.api.check())
  await until('and gets it signed in', async () => (await rail('Open Game')) === 'Not installed' && !!(await state()).games[1].latest?.locked)

  console.log('\nI. the internet connection’s 60 questions an hour are used up (a dorm, a school): signed in, it still works')
  hub.repos['matt/open-releases'].private = false
  hub.usedUp = true
  await app.close()
  await start()
  await until('the private game', async () => (await rail('Secret Game')) === '1.1.0 · up to date')
  await until('the public one', async () => (await big()) === 'Play' && !!(await state()).games[1].latest)
  await page.evaluate(() => window.api.signOut())
  await until('signed out, it says why', async () => (await state()).games[0].error?.startsWith('GitHub asked us to slow down') === true)
  ok('and what is installed plays', (await big()) === 'Play')
  hub.usedUp = false
  await page.evaluate(() => window.api.check())
  await until('and it’s back an hour later', async () => (await rail('Secret Game')) === 'Sign in for updates' && !(await state()).games[0].error)

  ok('GitHub’s rules were kept', hub.seen.wrong.length === 0, JSON.stringify(hub.seen.wrong))
} catch (e) {
  ok('the test ran to its end', false, e.stack)
} finally {
  await app?.close().catch(() => undefined)
  hub.close()
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed')
process.exit(bad ? 1 : 0)
