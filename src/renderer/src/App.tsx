import { useEffect, useMemo, useRef, useState, type CSSProperties, type JSX } from 'react'
import type { Account, GameView, Snapshot, Toast } from '../../shared/types'
import { Art } from './art'
import { Markdown } from './md'

const newer = (a: string, b: string): boolean => {
  const p = (v: string): number[] => v.replace(/^v/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0)
  const x = p(a)
  const y = p(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}
const hasUpdate = (g: GameView): boolean => g.installed && !!g.latest && !!g.version && newer(g.latest.version, g.version)
const mb = (n: number): string => `${Math.max(1, Math.round(n / 1048576))} MB`
const day = (iso: string): string => {
  const d = new Date(iso)
  return isNaN(+d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** a release's notes without the download instructions under the last "---" (meant for the GitHub page) */
const notesOf = (body: string): string => {
  const parts = body.replace(/\r/g, '').split(/\n-{3,}\n/)
  return (parts.length > 1 ? parts.slice(0, -1).join('\n---\n') : body).trim()
}

/** 1.1: a private game whose releases can't be seen: what to say, and what would help */
interface Gate {
  short: string
  head: string
  text: string
  help: 'signin' | 'invite' | 'app' | null
}
function gate(g: GameView, a: Account): Gate | null {
  if (!g.need) return null
  const { name, repo } = g.def
  // (just signed in or out: it's being looked up again)
  if ((g.need === 'signin') === !!a.login) return { short: 'Checking…', head: 'Looking for the newest version…', text: '', help: null }
  if (g.need === 'signin') {
    if (!a.ready) return { short: 'Private for now', head: `${name} is private for now`, text: g.installed ? 'Your copy still plays. New versions arrive here once signing in is switched on.' : 'It can’t be downloaded until signing in is switched on.', help: null }
    return g.installed
      ? { short: 'Sign in for updates', head: 'Sign in for updates', text: `${name} is by invitation. Sign in with GitHub and its updates arrive by themselves again. The copy you have plays without it.`, help: 'signin' }
      : { short: 'Sign in to install', head: `${name} is by invitation`, text: 'Sign in with GitHub so the launcher knows it’s you. Then the game installs here and keeps itself up to date.', help: 'signin' }
  }
  const [owner, home] = repo.split('/')
  if (a.login!.toLowerCase() === owner.toLowerCase()) return { short: 'Not connected yet', head: 'GitHub isn’t showing the launcher this game', text: `It’s yours, but the launcher’s GitHub App isn’t installed on ${home}. Install it there, then check again.`, help: 'app' }
  return { short: 'Not invited yet', head: 'This GitHub account isn’t invited yet', text: `You’re signed in as ${a.login}. Ask for an invitation to that name. Already have one? Accept it on GitHub, then check again.`, help: 'invite' }
}

/** the short line under each game in the library */
function status(g: GameView, a: Account): { text: string; tone?: 'hot' | 'bad' | 'dim' } {
  if (g.unsupported) return { text: 'Windows only', tone: 'dim' }
  if (g.busy) return { text: g.busy.pct != null ? `${g.busy.text.split(':')[0]} ${Math.floor(g.busy.pct)}%` : g.busy.text, tone: 'hot' }
  if (g.running) return { text: 'Playing now', tone: 'hot' }
  if (hasUpdate(g)) return { text: `Update: ${g.latest!.version}`, tone: 'hot' }
  const wall = gate(g, a)
  if (wall) return { text: wall.short, tone: g.installed ? undefined : 'dim' }
  if (g.installed) return { text: g.checked && !g.error && g.latest ? `${g.version} · up to date` : `${g.version ?? 'Installed'}` }
  if (g.checked && !g.latest && !g.error) return { text: 'Coming soon', tone: 'dim' }
  if (g.error && !g.latest) return { text: 'Not installed', tone: 'dim' }
  return { text: 'Not installed', tone: 'dim' }
}

function Toasts({ list, drop }: { list: (Toast & { id: number })[]; drop: (id: number) => void }): JSX.Element {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <button key={t.id} className={`toast ${t.tone}`} onClick={() => drop(t.id)}>
          {t.text}
        </button>
      ))}
    </div>
  )
}

function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }): JSX.Element {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span className="track">
        <span className="knob" />
      </span>
      {label}
    </button>
  )
}

function Confirm({ text, yes, onYes, onNo }: { text: string; yes: string; onYes: () => void; onNo: () => void }): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div className="scrim" onClick={onNo} onKeyDown={(e) => e.key === 'Escape' && onNo()}>
      <div className="dialog" role="alertdialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <p>{text}</p>
        <div className="row">
          <button className="btn ghost" ref={ref} onClick={onNo}>
            Keep it
          </button>
          <button className="btn danger" onClick={onYes}>
            {yes}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 1.1: signing in with GitHub: the code, and the way to the page it goes into */
function SignIn({ a, cancel }: { a: Account; cancel: () => void }): JSX.Element {
  const [sent, setSent] = useState(false)
  const main = useRef<HTMLButtonElement>(null)
  const code = a.pending?.code
  useEffect(() => main.current?.focus(), [code])
  return (
    <div className="scrim" onKeyDown={(e) => e.key === 'Escape' && cancel()}>
      <div className="dialog signin" role="dialog" aria-modal aria-labelledby="signin-head">
        <h2 id="signin-head">Sign in with GitHub</h2>
        <p>The button below copies this code and opens GitHub in your browser. Paste it there and press Authorize.</p>
        <div className="code">{code ?? <span className="dim">Getting a code…</span>}</div>
        <div className="row">
          <button className="btn ghost" onClick={cancel}>
            Cancel
          </button>
          <button
            className="btn big"
            ref={main}
            disabled={!code}
            onClick={() => {
              setSent(true)
              void window.api.toGitHub()
            }}
          >
            {sent ? 'Open GitHub again' : 'Copy and open GitHub'}
          </button>
        </div>
        <div className="waiting" role="status">
          {sent && (
            <>
              <div className="bar busy">
                <i />
              </div>
              <p>Copied. This closes by itself once you’ve authorized it.</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Game({ g, a, onRemove, signIn }: { g: GameView; a: Account; onRemove: () => void; signIn: () => void }): JSX.Element {
  const [menu, setMenu] = useState(false)
  const id = g.def.id
  const wall = gate(g, a)
  const upd = hasUpdate(g)
  const b = g.busy

  let primary: JSX.Element
  if (g.unsupported) primary = <button className="btn big" disabled>Windows only</button>
  else if (b)
    primary = (
      <button className="btn big" disabled>
        {b.what === 'download' ? 'Downloading…' : b.what === 'install' ? (g.installed ? 'Updating…' : 'Installing…') : 'Removing…'}
      </button>
    )
  else if (g.running) primary = <button className="btn big" disabled>Playing</button>
  else if (upd)
    primary = (
      <button className="btn big" onClick={() => void window.api.install(id)}>
        Update to {g.latest!.version}
      </button>
    )
  else if (g.installed)
    primary = (
      <button className="btn big" onClick={() => void window.api.play(id)}>
        Play
      </button>
    )
  else if (g.latest)
    primary = (
      <button className="btn big" onClick={() => void window.api.install(id)}>
        Install{g.latest.size ? <span className="size">{mb(g.latest.size)}</span> : null}
      </button>
    )
  else if (wall?.help === 'signin')
    primary = (
      <button className="btn big" onClick={signIn}>
        {wall.short}
      </button>
    )
  else
    primary = (
      <button className="btn big" disabled>
        {wall ? wall.short : g.checking || !g.checked ? 'Checking…' : g.error ? 'Offline' : 'Coming soon'}
      </button>
    )

  return (
    <section className="game" aria-label={g.def.name}>
      <div className="hero">
        <Art art={g.def.art} />
        <div className="title">
          <h1>{g.def.name}</h1>
          <p>{g.def.tagline}</p>
        </div>
      </div>

      <div className="actions">
        {primary}
        {upd && !b && !g.running && (
          <button className="btn ghost" onClick={() => void window.api.play(id)}>
            Play {g.version}
          </button>
        )}
        <div className="facts">
          {g.installed ? (
            <span>
              Installed <b>{g.version}</b>
            </span>
          ) : null}
          {g.latest && !(g.installed && g.version === g.latest.version) ? (
            <span>
              Newest <b>{g.latest.version}</b>
            </span>
          ) : g.installed && g.latest ? (
            <span>Up to date</span>
          ) : null}
          {g.error ? <span className="bad">{g.error}</span> : null}
        </div>
        <div className="spacer" />
        {!g.unsupported && <Switch on={g.auto} set={(v) => void window.api.setAuto(id, v)} label="Update by itself" />}
        <div className="more">
          <button className="btn icon" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            ···
          </button>
          {menu && (
            <div className="menu" onMouseLeave={() => setMenu(false)}>
              <button
                onClick={() => {
                  setMenu(false)
                  void window.api.check()
                }}
              >
                Check for updates
              </button>
              {g.installed && (
                <button
                  onClick={() => {
                    setMenu(false)
                    void window.api.folder(id)
                  }}
                >
                  Open game folder
                </button>
              )}
              {g.latest && (
                <button
                  onClick={() => {
                    setMenu(false)
                    void window.api.open(g.latest!.url)
                  }}
                >
                  Release page on GitHub
                </button>
              )}
              {g.installed && !g.running && !b && (
                <button
                  className="danger"
                  onClick={() => {
                    setMenu(false)
                    onRemove()
                  }}
                >
                  Uninstall…
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={`progress ${b ? 'show' : ''}`}>
        {b && (
          <>
            <div className={`bar ${b.pct == null ? 'busy' : ''}`}>
              <i style={{ width: b.pct == null ? undefined : `${b.pct}%` }} />
            </div>
            <div className="ptext">
              <span>{b.text}</span>
              {b.what === 'download' && (
                <button className="link" onClick={() => void window.api.cancel(id)}>
                  Cancel
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="notes">
        {g.latest ? (
          <>
            <h2>
              What&rsquo;s new in {g.latest.version}
              {g.latest.date && <span className="date">{day(g.latest.date)}</span>}
            </h2>
            {notesOf(g.latest.notes) ? (
              <Markdown text={notesOf(g.latest.notes)} />
            ) : (
              <p className="dim">This version came without notes.</p>
            )}
          </>
        ) : wall ? (
          <div className="gate">
            <h2>{wall.head}</h2>
            {wall.text && <p>{wall.text}</p>}
            {(wall.help === 'invite' || wall.help === 'app' || (wall.help === 'signin' && g.installed)) && (
              <div className="row">
                {wall.help === 'signin' ? (
                  <button className="btn" onClick={signIn}>
                    Sign in with GitHub
                  </button>
                ) : (
                  <>
                    <button className="btn" onClick={() => void window.api.open(wall.help === 'app' ? 'https://github.com/settings/apps' : `https://github.com/${g.def.repo}/invitations`)}>
                      {wall.help === 'app' ? 'Open your GitHub Apps' : 'Open the invitation'}
                    </button>
                    <button className="btn ghost" disabled={g.checking} onClick={() => void window.api.check()}>
                      {g.checking ? 'Checking…' : 'Check again'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="dim">{g.checked ? (g.error ? 'Release notes appear here once GitHub can be reached.' : `${g.def.name} hasn’t been released yet. It shows up here the moment it is.`) : 'Looking for the newest version…'}</p>
        )}
      </div>
    </section>
  )
}

function SettingsPanel({ s, close, signIn }: { s: Snapshot; close: () => void; signIn: () => void }): JSX.Element {
  const u = s.launcher.update
  const a = s.account
  return (
    <section className="settings" aria-label="Settings">
      <h1>Settings</h1>
      {(a.ready || a.login) && (
        <div className="setting">
          <div className="label">GitHub account</div>
          <p>{a.login ? `Signed in as ${a.login}.` : 'Nobody is signed in.'}</p>
          <button className="btn ghost" onClick={() => (a.login ? void window.api.signOut() : signIn())}>
            {a.login ? 'Sign out' : 'Sign in with GitHub'}
          </button>
          <p className="dim">Some games are by invitation, and this shows GitHub it’s you. The launcher can only read those games’ files. It never sees your password.</p>
        </div>
      )}
      <div className="setting">
        <Switch on={s.settings.hideWhilePlaying} set={(v) => void window.api.settings({ hideWhilePlaying: v })} label="Minimise the launcher while a game is running" />
      </div>
      <div className="setting">
        <div className="label">Games folder</div>
        <div className="path">{s.launcher.gamesDir}</div>
        <button className="btn ghost" onClick={() => void window.api.gamesFolder()}>
          Open folder
        </button>
        <p className="dim">Hullbreak installs where its own installer puts it, so it stays the same copy you already had.</p>
      </div>
      <div className="setting">
        <div className="label">Updates for each game</div>
        {s.games
          .filter((g) => !g.unsupported)
          .map((g) => (
            <Switch key={g.def.id} on={g.auto} set={(v) => void window.api.setAuto(g.def.id, v)} label={`${g.def.name} updates by itself`} />
          ))}
      </div>
      <div className="setting">
        <div className="label">Paradoxiie Launcher {s.launcher.version}</div>
        <p className="dim">
          {u.state === 'ready'
            ? `Version ${u.version} is downloaded and installs when you restart.`
            : u.state === 'downloading'
              ? `Downloading version ${u.version}…`
              : u.state === 'error'
                ? 'The last launcher update failed. It tries again later.'
                : 'The launcher keeps itself up to date.'}
        </p>
        <button className="btn ghost" onClick={() => void window.api.check()}>
          Check for updates now
        </button>
      </div>
      <button className="btn" onClick={close}>
        Done
      </button>
    </section>
  )
}

export function App(): JSX.Element {
  const [s, setS] = useState<Snapshot | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const [toasts, setToasts] = useState<(Toast & { id: number })[]>([])
  const [remove, setRemove] = useState<GameView | null>(null)
  const nextId = useRef(1)
  // 1.1: the sign-in box is up from the click until GitHub has answered, or it's cancelled (each go has its number)
  const [signing, setSigning] = useState(0)
  const turn = useRef(0)
  const signIn = (): void => {
    const n = ++turn.current
    setSigning(n)
    void window.api.signIn().finally(() => setSigning((v) => (v === n ? 0 : v)))
  }

  useEffect(() => {
    void window.api.state().then(setS)
    const off1 = window.api.onState(setS)
    const off2 = window.api.onToast((t) => {
      const id = nextId.current++
      setToasts((l) => [...l.slice(-3), { ...t, id }])
      setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), t.tone === 'bad' ? 9000 : 5000)
    })
    return () => {
      off1()
      off2()
    }
  }, [])

  const game = useMemo(() => {
    if (!s) return null
    const id = sel ?? s.settings.selected
    return s.games.find((g) => g.def.id === id) ?? s.games[0] ?? null
  }, [s, sel])

  const pick = (id: string): void => {
    setSel(id)
    setSettings(false)
    void window.api.settings({ selected: id })
  }

  if (!s) return <div className="app" />
  const u = s.launcher.update
  const a = s.account
  const accent = game?.def.accent ?? '#ffb000'

  return (
    <div className="app" style={{ '--p': accent } as CSSProperties}>
      <header className="titlebar">
        <span className="word">Paradoxiie</span>
        <span className="sub">launcher</span>
        {u.state === 'ready' && (
          <button className="ready" onClick={() => void window.api.restart()}>
            Launcher {u.version} is ready. Restart to update
          </button>
        )}
      </header>

      <nav className="rail" aria-label="Library">
        <div className="rail-head">Library</div>
        {s.games.map((g) => {
          const st = status(g, a)
          const on = !settings && game?.def.id === g.def.id
          return (
            <button key={g.def.id} className={`entry ${on ? 'on' : ''}`} style={{ '--g': g.def.accent } as CSSProperties} aria-current={on} onClick={() => pick(g.def.id)}>
              <span className="name">{g.def.name}</span>
              <span className={`st ${st.tone ?? ''}`}>
                {hasUpdate(g) && !g.busy && <i className="dot" />}
                {st.text}
              </span>
            </button>
          )
        })}
        <div className="spacer" />
        {a.login ? (
          <button className="entry small" onClick={() => setSettings(true)}>
            <span className="name">{a.login}</span>
            <span className="st dim">Signed in with GitHub</span>
          </button>
        ) : a.ready && s.games.some((g) => g.need) ? (
          <button className="entry small" onClick={signIn}>
            <span className="name">Sign in</span>
          </button>
        ) : null}
        <button className={`entry small ${settings ? 'on' : ''}`} onClick={() => setSettings(!settings)}>
          <span className="name">Settings</span>
        </button>
        <div className="ver">v{s.launcher.version}</div>
      </nav>

      <main className="main">{settings ? <SettingsPanel s={s} close={() => setSettings(false)} signIn={signIn} /> : game ? <Game key={game.def.id} g={game} a={a} onRemove={() => setRemove(game)} signIn={signIn} /> : <p className="empty">No games in the library yet.</p>}</main>

      <Toasts list={toasts} drop={(id) => setToasts((l) => l.filter((x) => x.id !== id))} />
      {signing > 0 && (
        <SignIn
          key={signing}
          a={a}
          cancel={() => {
            setSigning(0)
            void window.api.cancelSignIn()
          }}
        />
      )}
      {remove && (
        <Confirm
          text={`Remove ${remove.def.name} from this PC? Your saves stay; you can install it again any time.`}
          yes="Uninstall"
          onNo={() => setRemove(null)}
          onYes={() => {
            void window.api.uninstall(remove.def.id)
            setRemove(null)
          }}
        />
      )}
    </div>
  )
}
