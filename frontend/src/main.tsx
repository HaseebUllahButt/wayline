import { useState, useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownUp,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  FlaskConical,
  LoaderCircle,
  Moon,
  ShieldCheck,
  Sun,
  Truck,
  X,
} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import 'leaflet/dist/leaflet.css'
import { TripMap } from './TripMap'
import {
  type Form,
  type Trip,
  type Route,
  initial,
  date,
  duration,
  local,
  clock,
  zone,
  levels,
  colors,
} from './trip'
import './style.css'

function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-content">
        <div className="spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Risk({ level }: { level: number }) {
  return (
    <span className="risk">
      <i style={{ background: colors[level] }} />
      {levels[level]}
      {level < 4 ? ' risk' : ''}
    </span>
  )
}
function Guide() {
  return (
    <>
      <p>
        Each checkpoint takes the highest risk from wind, rain and snow at its estimated arrival
        time.
      </p>
      <table>
        <thead>
          <tr>
            <th>Risk</th>
            <th>
              Wind
              <br />
              mph
            </th>
            <th>
              Rain
              <br />
              in/hr
            </th>
            <th>
              Snow
              <br />
              in/hr
            </th>
          </tr>
        </thead>
        <tbody>
          {levels.map((level, i) => (
            <tr key={level}>
              <td>
                <Risk level={i} />
              </td>
              <td>{['<25', '25–<35', '35–<45', '45–<55', '≥55'][i]}</td>
              <td>{['<0.10', '0.10–<0.25', '0.25–<0.50', '0.50–1', '>1'][i]}</td>
              <td>{['<0.5', '0.5–<1', '1–<2', '2–3', '>3'][i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Load limits</h3>
      <p>
        Above 30,000 lb, winds of 45 mph or more mean no travel. Above 40,000 lb, winds from 35 to
        under 45 mph mean severe risk.
      </p>
      <h3>How we compare routes</h3>
      <p>
        We exclude routes with any no-travel checkpoint. We compare severe miles first, then high
        miles, average risk by distance and finally travel time.
      </p>
      <p>
        Each checkpoint represents the road halfway to its neighbors. The slider shows weather at
        one time across the corridor. It does not change arrival estimates.
      </p>
      <h3>Planning limits</h3>
      <p>
        OSRM estimates driving times without truck restrictions, breaks or live traffic. Check
        clearances, closures and official warnings before driving.
      </p>
      <p>
        Live forecasts and place search by{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        . Roads from OpenStreetMap via OSRM. All times use your device time zone.
      </p>
    </>
  )
}
function Details({ route, trip }: { route: Route; trip: Trip }) {
  return (
    <>
      <p>
        {trip.origin} to {trip.destination} · {duration(route.duration)} ·{' '}
        {Math.round(route.distance)} mi
      </p>
      <div className="exposure">
        {route.miles.map(
          (m, i) =>
            m > 0 && (
              <span key={i}>
                <Risk level={i} />
                <b>{m.toFixed(1)} mi</b>
              </span>
            ),
        )}
      </div>
      <p>
        Average risk {route.average.toFixed(2)} / 4 · {trip.load.toLocaleString('en-US')} lb ·{' '}
        {trip.sample ? 'Sample' : 'Forecast'} at arrival ({zone})
      </p>
      <table>
        <thead>
          <tr>
            <th>Mile</th>
            <th>ETA</th>
            <th>
              Wind
              <br />
              mph
            </th>
            <th>
              Rain
              <br />
              in/hr
            </th>
            <th>
              Snow
              <br />
              in/hr
            </th>
            <th>Risk</th>
          </tr>
        </thead>
        <tbody>
          {route.points.map((p) => (
            <tr key={p.mile}>
              <td>{Math.round(p.mile)}</td>
              <td>
                {date(p.eta)}
                <br />
                {clock(p.eta)}
              </td>
              <td>{p.weather[0].toFixed(1)}</td>
              <td>{+p.weather[1].toFixed(3)}</td>
              <td>{+p.weather[2].toFixed(3)}</td>
              <td>
                <Risk level={p.risk} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
function why(trip: Trip) {
  if (trip.best === null) return 'No travel. Every route has a blocked checkpoint.'
  let candidates = trip.routes.filter((r) => r.peak < 4)
  const best = trip.routes[trip.best]
  if (candidates.length === 1) return 'Only one route avoids no-travel conditions.'
  for (const [value, reason] of [
    [(r: Route) => r.miles[3], 'Fewest miles in severe weather'],
    [(r: Route) => r.miles[2], 'Fewest miles at high risk'],
    [(r: Route) => r.average, 'Lowest average weather risk'],
    [(r: Route) => r.duration, 'Fastest of the equally rated routes'],
  ] as const) {
    candidates = candidates.filter((r) => value(r) === value(best))
    if (candidates.length === 1) return reason
  }
  return 'Tied on risk and travel time'
}
function App() {
  const [trip, setTrip] = useState<Trip>()
  const [form, setForm] = useState<Form>(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, select] = useState(0)
  const [modal, setModal] = useState<'guide' | 'details'>()
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const active = useRef<AbortController | null>(null)
  async function load(input?: Form) {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/trip', {
        signal: controller.signal,
        method: input ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: input ? JSON.stringify(input) : undefined,
      })
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw new Error('Cannot reach the trip planner. Try again.')
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      const { origin, destination, departure, interval, load } = data
      setForm({ origin, destination, departure, interval, load })
      select(data.best ?? 0)
      setTrip(data)
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Could not plan this trip.')
    } finally {
      if (active.current === controller) setLoading(false)
    }
  }
  useEffect(() => {
    load()
    return () => active.current?.abort()
  }, [])
  function submit(event: FormEvent) {
    event.preventDefault()
    load(form)
  }
  return (
    <div className="app" data-theme={dark ? 'dark' : 'light'}>
      <main>
        <aside>
          <header>
            <h1 className="brand">
              <svg viewBox="0 0 44 32" width="40" aria-hidden="true">
                <path fill="currentColor" d="M1 4h8l6.5 15L22 4h8L19 28h-7z" />
                <path fill="#20ad88" d="M23 28 34 4h8L31 28z" />
              </svg>
              Wayline
            </h1>
            <nav>
              <button
                onClick={() => load()}
                className="icon"
                title="Sample trip"
                aria-label="Sample trip"
              >
                <FlaskConical />
              </button>
              <button
                onClick={() => setModal('guide')}
                className="icon"
                aria-label="About risk"
                title="Risk guide"
              >
                <CircleHelp />
              </button>
              <button
                onClick={() => setDark(!dark)}
                className="icon"
                aria-label="Change color theme"
              >
                {dark ? <Sun /> : <Moon />}
              </button>
            </nav>
          </header>
          <form onSubmit={submit}>
            <fieldset disabled={loading}>
              <div className="places">
                <label>
                  <span>A</span>
                  <input
                    required
                    aria-label="Origin"
                    maxLength={100}
                    placeholder="Origin city"
                    value={form.origin}
                    onChange={(e) => setForm({ ...form, origin: e.target.value })}
                  />
                </label>
                <label>
                  <span>B</span>
                  <input
                    required
                    aria-label="Destination"
                    maxLength={100}
                    placeholder="Destination city"
                    value={form.destination}
                    onChange={(e) => setForm({ ...form, destination: e.target.value })}
                  />
                </label>
                <button
                  className="swap icon"
                  type="button"
                  aria-label="Swap locations"
                  onClick={() =>
                    setForm({ ...form, origin: form.destination, destination: form.origin })
                  }
                >
                  <ArrowDownUp />
                </button>
              </div>
              <div className="inputs">
                <label>
                  Departure · {zone}
                  <span className="departure">
                    <CalendarDays />
                    {form.departure
                      ? date(form.departure) + ', ' + clock(form.departure)
                      : 'Select date'}
                    <input
                      type="datetime-local"
                      aria-label="Departure"
                      required
                      value={local(form.departure)}
                      onChange={(e) =>
                        setForm({ ...form, departure: Date.parse(e.target.value) / 1000 })
                      }
                    />
                  </span>
                </label>
                <label>
                  Load weight
                  <span className="weight">
                    <input
                      type="number"
                      required
                      min="0"
                      max="1000000"
                      placeholder="0"
                      value={Number.isNaN(form.load) ? '' : form.load}
                      onChange={(e) => setForm({ ...form, load: e.target.valueAsNumber })}
                    />
                    <span>lb</span>
                  </span>
                </label>
              </div>
              <div className="interval">
                Checkpoint spacing
                <div className="segments">
                  {[10, 25, 50].map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={form.interval === v}
                      onClick={() => setForm({ ...form, interval: v })}
                    >
                      {v} mi
                    </button>
                  ))}
                </div>
              </div>
              <button className="primary" disabled={loading}>
                {loading ? (
                  <>
                    <LoaderCircle className="spin" /> Checking routes…
                  </>
                ) : (
                  <>
                    Compare routes
                    <ArrowRight />
                  </>
                )}
              </button>
            </fieldset>
            {error && (
              <div role="alert">
                {error}
                {trip && ' Previous results still shown.'}
                <button
                  type="button"
                  className="icon"
                  aria-label="Dismiss error"
                  onClick={() => setError('')}
                >
                  <X />
                </button>
              </div>
            )}
          </form>
          {trip && (
            <section className="results" aria-label="Route options">
              <div className="spread">
                <h2>Route options</h2>
                <span className="source">{trip.sample ? 'Sample weather' : 'Live forecast'}</span>
              </div>
              {trip.routes.length < 3 && (
                <p>
                  Only {trip.routes.length} distinct route{trip.routes.length === 1 ? '' : 's'}{' '}
                  available.
                </p>
              )}
              {trip.best === null && <strong role="status">{why(trip)}</strong>}
              {trip.routes.map((r, i) => (
                <article key={i} className={i === selected ? 'selected' : ''}>
                  <button className="route" aria-pressed={selected === i} onClick={() => select(i)}>
                    <span className="row">
                      <b>{duration(r.duration)}</b>
                      <span>{Math.round(r.distance)} mi</span>
                      <Risk level={r.peak} />
                    </span>
                    <span className="row via">
                      <span>Via {r.name}</span>
                      <span>
                        {date(trip.departure + r.duration)}, {clock(trip.departure + r.duration)}
                      </span>
                    </span>
                    <span className="risk-line" aria-label="Risk along the route">
                      {r.points.map((p, j) => (
                        <i
                          key={j}
                          style={{
                            background: colors[p.risk],
                            flexGrow:
                              r.points[Math.min(j + 1, r.points.length - 1)].mile -
                              r.points[Math.max(0, j - 1)].mile,
                          }}
                        />
                      ))}
                    </span>
                    {trip.best === i && (
                      <em title="Recommended route">
                        <ShieldCheck />
                        Best · {why(trip)}
                      </em>
                    )}
                  </button>
                  <button
                    aria-label={'Details via ' + r.name}
                    className="icon detail"
                    onClick={() => {
                      select(i)
                      setModal('details')
                    }}
                  >
                    <ChevronRight />
                  </button>
                </article>
              ))}
              <small>
                <Truck />
                Check truck limits before driving.{' '}
                <button onClick={() => setModal('guide')}>Risk guide</button>
              </small>
            </section>
          )}
        </aside>
        {trip ? (
          <TripMap {...{ trip, selected, select, dark }} details={() => setModal('details')} />
        ) : (
          <div className="placeholder">{loading && <LoaderCircle className="spin" />}</div>
        )}
      </main>
      {modal && (
        <Modal
          title={modal === 'guide' ? 'Risk guide' : 'Via ' + trip!.routes[selected].name}
          close={() => setModal(undefined)}
        >
          {modal === 'guide' ? <Guide /> : <Details trip={trip!} route={trip!.routes[selected]} />}
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
