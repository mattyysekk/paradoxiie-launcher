/* The big line drawing behind each game's name. Everything is drawn in currentColor (the game's accent),
   with enemies in --e, so it takes on whichever game is selected. */
import type { JSX } from 'react'

const GLOW = (
  <defs>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.4" result="b" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    {/* a slight pen wobble for the hand-drawn game */}
    <filter id="sketch" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
      <feDisplacementMap in="SourceGraphic" scale="3.2" />
      <feGaussianBlur stdDeviation="1.6" result="b" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </defs>
)

/* Hullbreak: a block-built warship seen from above, its radar sweeping, a hostile locked on */
const HULL = [
  '.......BBBB.........',
  '....BBBBTBBBBBB.....',
  '..EBBBBBBBBBBBBBB...',
  'EEBBBRBBBBBTBBBBBBB.',
  'EEBBBBBBCBBBBBBBBBBB',
  'EEBBBRBBBBBTBBBBBBB.',
  '..EBBBBBBBBBBBBBB...',
  '....BBBBTBBBBBB.....',
  '.......BBBB.........'
]
const S = 18

function Hullbreak(): JSX.Element {
  const w = HULL[0].length * S
  const h = HULL.length * S
  const ox = 340
  const oy = 150 - h / 2
  const cx = ox + w / 2
  const cy = oy + h / 2
  const parts: JSX.Element[] = []
  HULL.forEach((row, r) =>
    [...row].forEach((c, k) => {
      if (c === '.') return
      const x = ox + k * S
      const y = oy + r * S
      const key = `${r}-${k}`
      parts.push(<rect key={key} x={x + 1.5} y={y + 1.5} width={S - 3} height={S - 3} opacity={c === 'B' ? 0.55 : 1} />)
      if (c === 'T')
        parts.push(
          <g key={key + 't'}>
            <circle cx={x + S / 2} cy={y + S / 2} r={5} />
            <line x1={x + S / 2 + 5} y1={y + S / 2} x2={x + S / 2 + 20} y2={y + S / 2} />
          </g>
        )
      if (c === 'R')
        parts.push(
          <g key={key + 'r'}>
            <line x1={x + 5} y1={y + 5} x2={x + S - 5} y2={y + S - 5} />
            <line x1={x + S - 5} y1={y + 5} x2={x + 5} y2={y + S - 5} />
          </g>
        )
      if (c === 'C') parts.push(<circle key={key + 'c'} cx={x + S / 2} cy={y + S / 2} r={4} fill="currentColor" />)
      if (c === 'E' && (k === 0 || row[k - 1] === '.'))
        parts.push(
          <g key={key + 'e'} className="flame">
            <line x1={x - 4} y1={y + 6} x2={x - 24} y2={y + 6} />
            <line x1={x - 4} y1={y + S - 6} x2={x - 16} y2={y + S - 6} />
          </g>
        )
    })
  )
  const ex = 770
  const ey = 92
  return (
    <svg viewBox="0 0 860 380" preserveAspectRatio="xMidYMid slice" className="art" aria-hidden>
      {GLOW}
      <defs>
        <radialGradient id="sweep" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform={`translate(${cx} ${cy}) scale(330)`}>
          <stop offset="0" stopColor="currentColor" stopOpacity="0.3" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth={1}>
        {[90, 170, 250, 330].map((r) => (
          <circle key={r} cx={cx} cy={cy} r={r} opacity={0.14} strokeDasharray={r > 200 ? '2 6' : undefined} />
        ))}
        <line x1={cx - 340} y1={cy} x2={cx + 340} y2={cy} opacity={0.08} />
        <line x1={cx} y1={cy - 340} x2={cx} y2={cy + 340} opacity={0.08} />
      </g>
      <g className="sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <path d={`M${cx},${cy} L${cx + 330},${cy} A330,330 0 0,0 ${cx + 330 * Math.cos(-0.5)},${cy + 330 * Math.sin(-0.5)} Z`} fill="url(#sweep)" />
        <line x1={cx} y1={cy} x2={cx + 330} y2={cy} stroke="currentColor" strokeWidth={1.2} opacity={0.5} />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth={1.6} filter="url(#glow)">
        {parts}
      </g>
      {/* the hostile, locked */}
      <g fill="none" stroke="var(--e)" strokeWidth={1.6} filter="url(#glow)">
        <rect x={ex - 11} y={ey - 22} width={18} height={18} />
        <rect x={ex - 11} y={ey - 2} width={18} height={18} />
        <rect x={ex + 9} y={ey - 12} width={18} height={18} />
        <rect x={ex - 31} y={ey - 12} width={18} height={18} />
        <g className="lock">
          <path d={`M${ex - 48},${ey - 38} h12 M${ex - 48},${ey - 38} v12 M${ex + 46},${ey - 38} h-12 M${ex + 46},${ey - 38} v12 M${ex - 48},${ey + 34} h12 M${ex - 48},${ey + 34} v-12 M${ex + 46},${ey + 34} h-12 M${ex + 46},${ey + 34} v-12`} />
        </g>
      </g>
      <g stroke="currentColor" strokeWidth={1.4} filter="url(#glow)" className="tracer">
        <line x1={ox + 11 * S + 30} y1={oy + 3 * S + 9} x2={ex - 60} y2={ey + 4} strokeDasharray="10 14" />
      </g>
    </svg>
  )
}

/* Enemy Skies: a fighter climbing through drifting cloud, two enemies diving at it */
const PLANE =
  'M0,-70 C7,-67 10,-52 10,-32 L9,38 C8,54 4,62 0,64 C-4,62 -8,54 -9,38 L-10,-32 C-10,-52 -7,-67 0,-70 Z ' +
  'M-10,-20 L-90,-6 C-96,-4 -96,6 -90,8 L-10,14 M10,-20 L90,-6 C96,-4 96,6 90,8 L10,14 ' +
  'M-8,44 L-34,52 C-37,54 -37,60 -34,61 L-6,59 M8,44 L34,52 C37,54 37,60 34,61 L6,59'
const COCKPIT = 'M0,-40 C5,-38 6,-26 5,-16 C3,-12 -3,-12 -5,-16 C-6,-26 -5,-38 0,-40 Z'
const CLOUD = 'M0,0 C2,-16 22,-20 30,-8 C36,-24 66,-22 70,-4 C84,-8 96,6 86,14 L-2,14 C-14,12 -12,0 0,0 Z'

function Plane({ x, y, s, flip, enemy }: { x: number; y: number; s: number; flip?: boolean; enemy?: boolean }): JSX.Element {
  return (
    <g transform={`translate(${x} ${y}) scale(${s}) rotate(${flip ? 180 : 0})`} stroke={enemy ? 'var(--e)' : 'currentColor'}>
      <path d={PLANE} />
      <path d={COCKPIT} />
      <line x1={-20} y1={-73} x2={20} y2={-73} className={enemy ? undefined : 'prop'} />
      <circle cx={0} cy={-71} r={3} />
      {/* panel lines */}
      <path d="M-50,-12 L-52,10 M50,-12 L52,10 M-4,20 L4,20 M-4,30 L4,30" opacity={0.5} />
    </g>
  )
}

function Skies(): JSX.Element {
  const clouds = [
    [60, 40, 1.4],
    [520, 10, 1.1],
    [700, 200, 1.6],
    [250, 260, 1.2],
    [40, 300, 0.9],
    [430, 150, 0.8]
  ]
  return (
    <svg viewBox="0 0 860 380" preserveAspectRatio="xMidYMid slice" className="art" aria-hidden>
      {GLOW}
      <g fill="none" stroke="currentColor" strokeWidth={1.3} filter="url(#sketch)" opacity={0.42}>
        <g className="drift">
          {clouds.map(([x, y, s], i) => (
            <path key={i} d={CLOUD} transform={`translate(${x} ${y}) scale(${s})`} />
          ))}
          {clouds.map(([x, y, s], i) => (
            <path key={'b' + i} d={CLOUD} transform={`translate(${x} ${y - 380}) scale(${s})`} />
          ))}
        </g>
      </g>
      {/* speed lines */}
      <g stroke="currentColor" strokeWidth={1} opacity={0.3} className="speed">
        {[360, 420, 470, 680, 720, 640].map((x, i) => (
          <line key={x} x1={x} y1={40 + i * 50} x2={x} y2={90 + i * 50} />
        ))}
      </g>
      <g fill="none" strokeWidth={1.8} strokeLinejoin="round" filter="url(#sketch)">
        <Plane x={560} y={250} s={1.05} />
        <Plane x={705} y={92} s={0.55} flip enemy />
        <Plane x={790} y={160} s={0.45} flip enemy />
      </g>
      <g stroke="currentColor" strokeWidth={2} filter="url(#glow)" className="shots">
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <line x1={546} y1={150 - i * 40} x2={546} y2={136 - i * 40} />
            <line x1={574} y1={150 - i * 40} x2={574} y2={136 - i * 40} />
          </g>
        ))}
      </g>
    </svg>
  )
}

/* SCP-MTF Command: a squad's camera down a containment corridor, the far door open a crack and something in it */
const NEAR = [360, 70, 790, 310]
const FAR = [532, 124, 618, 226]
const at = (t: number): number[] => NEAR.map((n, i) => n + (FAR[i] - n) * t)

function Mtf(): JSX.Element {
  const ribs = [0.32, 0.56, 0.74, 0.86]
  const [fx0, fy0, fx1, fy1] = FAR
  const mid = (fx0 + fx1) / 2
  return (
    <svg viewBox="0 0 860 380" preserveAspectRatio="xMidYMid slice" className="art" aria-hidden>
      {GLOW}
      {/* the corridor */}
      <g fill="none" stroke="currentColor" strokeWidth={1.3} filter="url(#glow)">
        {[0, 1].map((i) =>
          [0, 1].map((j) => (
            <line key={`${i}${j}`} x1={NEAR[i * 2]} y1={NEAR[j * 2 + 1]} x2={FAR[i * 2]} y2={FAR[j * 2 + 1]} opacity={0.6} />
          ))
        )}
        {ribs.map((t, k) => {
          const [a, b, c, d] = at(t)
          return <rect key={t} x={a} y={b} width={c - a} height={d - b} opacity={0.5 - k * 0.08} />
        })}
        {/* lights down the ceiling, one of them going */}
        {ribs.map((t, k) => {
          const [a, b, c] = at(t - 0.12)
          const cx = (a + c) / 2
          const w = (c - a) * 0.12
          return <line key={'l' + t} x1={cx - w} y1={b + 4} x2={cx + w} y2={b + 4} strokeWidth={2.2} className={k === 1 ? 'flicker' : undefined} />
        })}
        {/* hazard stripes on the floor before the door */}
        {[0, 1, 2, 3, 4, 5, 6].map((k) => {
          const [a, , c, d] = at(0.8)
          const x = a + ((c - a) / 7) * k
          return <line key={'h' + k} x1={x} y1={d} x2={x + (c - a) / 7} y2={fy1 + 2} opacity={0.45} />
        })}
        {/* the door, its two halves open a gap */}
        <rect x={fx0} y={fy0} width={fx1 - fx0} height={fy1 - fy0} />
        <path d={`M${fx0 + 4},${fy0 + 8} H${fx1 - 4} M${mid - 13},${fy0 + 8} V${fy1} M${mid + 13},${fy0 + 8} V${fy1}`} />
        <path d={`M${fx0 + 8},${fy0 + 30} H${mid - 19} M${mid + 19},${fy0 + 30} H${fx1 - 8}`} opacity={0.5} />
      </g>
      {/* what's in the doorway */}
      <g fill="none" stroke="var(--e)" strokeWidth={1.4} filter="url(#glow)">
        {/* tall, thin, too still: a long head, arms down past its knees */}
        <path
          d={`M${mid},${fy0 + 12} C${mid + 6},${fy0 + 12} ${mid + 6},${fy0 + 30} ${mid + 3},${fy0 + 34} L${mid + 5},${fy0 + 40} L${mid + 4},${fy1}
             M${mid},${fy0 + 12} C${mid - 6},${fy0 + 12} ${mid - 6},${fy0 + 30} ${mid - 3},${fy0 + 34} L${mid - 5},${fy0 + 40} L${mid - 4},${fy1}
             M${mid + 5},${fy0 + 40} L${mid + 9},${fy0 + 82} M${mid - 5},${fy0 + 40} L${mid - 9},${fy0 + 82}`}
        />
        <circle cx={mid - 2} cy={fy0 + 22} r={1.1} fill="var(--e)" />
        <circle cx={mid + 2} cy={fy0 + 22} r={1.1} fill="var(--e)" />
        <circle cx={mid} cy={fy0 - 10} r={4} className="lock" fill="var(--e)" />
        <g className="lock">
          <path d={`M${mid - 26},${fy0 + 4} h10 M${mid - 26},${fy0 + 4} v10 M${mid + 26},${fy0 + 4} h-10 M${mid + 26},${fy0 + 4} v10 M${mid - 26},${fy1 - 2} h10 M${mid - 26},${fy1 - 2} v-10 M${mid + 26},${fy1 - 2} h-10 M${mid + 26},${fy1 - 2} v-10`} />
        </g>
      </g>
      {/* the camera's frame: corners, recording, the camera and the time */}
      <g fill="none" stroke="currentColor" strokeWidth={1.6} filter="url(#glow)">
        <path d="M330,40 h28 M330,40 v28 M830,40 h-28 M830,40 v28 M330,340 h28 M330,340 v-28 M830,340 h-28 M830,340 v-28" />
      </g>
      <g fill="currentColor" fontFamily="ui-monospace, Consolas, monospace" fontSize={13} letterSpacing={1}>
        <circle cx={354} cy={63} r={4.5} fill="var(--e)" className="rec" />
        <text x={366} y={68}>REC</text>
        <text x={806} y={68} textAnchor="end" opacity={0.75}>CAM 04</text>
        <text x={806} y={326} textAnchor="end" opacity={0.75}>03:14:07</text>
      </g>
      {/* scanlines, and a brighter band rolling down */}
      <g stroke="currentColor" strokeWidth={1} opacity={0.06}>
        {Array.from({ length: 38 }, (_, k) => (
          <line key={k} x1={330} y1={44 + k * 8} x2={830} y2={44 + k * 8} />
        ))}
      </g>
      <rect x={330} y={40} width={500} height={26} fill="currentColor" opacity={0.05} className="scan" />
    </svg>
  )
}

/* Paralysed Mind: the hatch window at night; something waits at the glass. When the lamp goes, its eyes shine. */
function Mind(): JSX.Element {
  const [x0, y0, x1, y1] = [470, 64, 760, 286]
  const cx = (x0 + x1) / 2
  const rivets: [number, number][] = []
  for (let k = 0; k <= 8; k++) {
    rivets.push([x0 - 14 + ((x1 - x0 + 28) / 8) * k, y0 - 14], [x0 - 14 + ((x1 - x0 + 28) / 8) * k, y1 + 14])
  }
  for (let k = 1; k < 5; k++) rivets.push([x0 - 14, y0 - 14 + ((y1 - y0 + 28) / 5) * k], [x1 + 14, y0 - 14 + ((y1 - y0 + 28) / 5) * k])
  return (
    <svg viewBox="0 0 860 380" preserveAspectRatio="xMidYMid slice" className="art" aria-hidden>
      {GLOW}
      <g transform="translate(90 40) scale(0.84)">
        {/* the wall and the hatch window, riveted */}
        <g fill="none" stroke="currentColor" strokeWidth={1.4} filter="url(#glow)">
          <rect x={x0 - 22} y={y0 - 22} width={x1 - x0 + 44} height={y1 - y0 + 44} rx={10} opacity={0.75} />
          <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={4} />
          {rivets.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={2.2} opacity={0.6} />
          ))}
          {/* the drawer for the forearm, and the intercom */}
          <rect x={cx - 62} y={y1 + 26} width={124} height={18} rx={2} opacity={0.8} />
          <path d={`M${cx - 44},${y1 + 35} h88`} opacity={0.5} />
          {[0, 1, 2, 3].map((k) => (
            <line key={k} x1={x1 + 44} y1={y0 + 70 + k * 9} x2={x1 + 74} y2={y0 + 70 + k * 9} opacity={0.55} />
          ))}
          <rect x={x1 + 38} y={y0 + 60} width={42} height={42} rx={4} opacity={0.55} />
        </g>
        {/* the one behind the glass: head and shoulders, too still */}
        <g fill="none" stroke="currentColor" strokeWidth={1.3} className="lit" filter="url(#sketch)">
          <path
            d={`M${cx},${y0 + 52} C${cx + 34},${y0 + 52} ${cx + 38},${y0 + 104} ${cx + 22},${y0 + 128} L${cx + 18},${y0 + 146}
               C${cx + 64},${y0 + 156} ${cx + 96},${y0 + 176} ${cx + 108},${y1} M${cx},${y0 + 52} C${cx - 34},${y0 + 52}
               ${cx - 38},${y0 + 104} ${cx - 22},${y0 + 128} L${cx - 18},${y0 + 146} C${cx - 64},${y0 + 156} ${cx - 96},${y0 + 176} ${cx - 108},${y1}`}
            opacity={0.7}
          />
          <path d={`M${cx - 16},${y0 + 92} h10 M${cx + 6},${y0 + 92} h10 M${cx - 8},${y0 + 120} h16`} opacity={0.45} />
        </g>
        {/* in the dark, its eyes catch the light */}
        <g fill="var(--e)" filter="url(#glow)" className="shine">
          <ellipse cx={cx - 11} cy={y0 + 92} rx={4.5} ry={2.4} />
          <ellipse cx={cx + 11} cy={y0 + 92} rx={4.5} ry={2.4} />
        </g>
        {/* the glass: a couple of glints */}
        <g stroke="currentColor" strokeWidth={1} opacity={0.3}>
          <line x1={x0 + 24} y1={y0 + 70} x2={x0 + 70} y2={y0 + 24} />
          <line x1={x0 + 24} y1={y0 + 96} x2={x0 + 96} y2={y0 + 24} />
          <line x1={x1 - 60} y1={y1 - 16} x2={x1 - 16} y2={y1 - 60} />
        </g>
        {/* the lamp over the hatch */}
        <g fill="none" stroke="currentColor" strokeWidth={1.6} filter="url(#glow)" className="lamp">
          <path d={`M${cx - 18},${y0 - 40} h36 l-8,12 h-20 Z`} />
          <path d={`M${cx - 70},${y0 - 6} L${cx - 14},${y0 - 28} M${cx + 70},${y0 - 6} L${cx + 14},${y0 - 28}`} opacity={0.35} />
        </g>
        {/* the reader's needle, climbing and falling back */}
        <g fill="none" stroke="currentColor" strokeWidth={1.3} filter="url(#glow)" opacity={0.8}>
          <path d={`M${x0 - 92},${y1 - 8} A34,34 0 0,1 ${x0 - 24},${y1 - 8}`} />
          <path d={`M${x0 - 96},${y1 - 8} h76 v26 h-76 Z`} opacity={0.6} />
          <line x1={x0 - 58} y1={y1 - 8} x2={x0 - 58} y2={y1 - 38} className="needle" style={{ transformOrigin: `${x0 - 58}px ${y1 - 8}px` }} />
        </g>
      </g>
    </svg>
  )
}

export function Art({ art }: { art?: string }): JSX.Element {
  if (art && /^https?:\/\//.test(art)) return <img className="art" src={art} alt="" />
  if (art === 'skies') return <Skies />
  if (art === 'mtf') return <Mtf />
  if (art === 'mind') return <Mind />
  return <Hullbreak />
}
