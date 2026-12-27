import { useState, useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownUp, ChevronRight, LoaderCircle, Moon, Sun, X } from 'lucide-react'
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
  spans,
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
      <i className={'r' + level} />
      {levels[level]}
      {level < 4 ? ' risk' : ''}
    </span>
  )
}
function Checking() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12000)
    return () => clearTimeout(timer)
  }, [])
  return (
    <>
      <LoaderCircle className="spin" />
      {slow ? 'Long trips can take a minute…' : 'Checking routes…'}
    </>
  )
}
function Lane({ route }: { route: Route }) {
  return (
    <span
      className={route.points.length > 60 ? 'lane fine' : 'lane'}
      role="img"
      aria-label="Risk along the route"
    >
      {spans(route).map((s, i) => (
        <i key={i} className={'r' + s.risk} style={{ flexGrow: s.to - s.from }} />
      ))}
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
        {trip.origin} to {trip.destination}, {duration(route.duration)},{' '}
        {Math.round(route.distance)} mi
      </p>
      <Lane route={route} />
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
      <table className="checkpoints">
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
          {route.points.map((p, i) => (
            <tr key={p.mile}>
              <td>{Math.round(p.mile)}</td>
              <td>
                {clock(p.eta)}
                {(!i || date(p.eta) !== date(route.points[i - 1].eta)) && (
                  <span>{date(p.eta)}</span>
                )}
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
      <p>
        {trip.sample ? 'Sample' : 'Forecast'} weather at arrival, {zone}. Average risk{' '}
        {route.average.toFixed(2)} of 4 with {trip.load.toLocaleString('en-US')} lb.
      </p>
    </>
  )
}
function exposure(route: Route) {
  const parts = route.miles
    .map((m, i) => ({ miles: Math.max(1, Math.round(m)), any: m > 0, level: levels[i] }))
    .slice(1)
    .filter((p) => p.any)
    .reverse()
    .slice(0, 2)
    .map((p) => p.miles + ' mi ' + p.level.toLowerCase())
  return parts.join(', ') || 'Low risk all the way'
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
  const [editing, setEditing] = useState(false)
  const active = useRef<AbortController | null>(null)
  const editButton = useRef<HTMLButtonElement>(null)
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
      setEditing(false)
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
  function cancel() {
    active.current?.abort()
    if (trip) {
      const { origin, destination, departure, interval, load } = trip
      setForm({ origin, destination, departure, interval, load })
    }
    setError('')
    setEditing(false)
    requestAnimationFrame(() => editButton.current?.focus())
  }
  const open = editing || (!trip && !loading)
  return (
    <div className="app" data-theme={dark ? 'dark' : 'light'}>
      <main>
        <aside>
          <header>
            <h1>
              <svg viewBox="0 0 44 32" width="34" aria-hidden="true">
                <path fill="currentColor" d="M1 4h8l6.5 15L22 4h8L19 28h-7z" />
                <path fill="currentColor" opacity=".45" d="M23 28 34 4h8L31 28z" />
              </svg>
              Wayline
            </h1>
            <button
              onClick={() => setDark(!dark)}
              className="icon"
              title={dark ? 'Light theme' : 'Dark theme'}
              aria-label="Change color theme"
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </header>
          <div className="trip">
            {error && (
              <div role="alert">
                <span>
                  {error}
                  {trip && ' Previous results still shown.'}
                </span>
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
            {open ? (
              <form onSubmit={submit}>
                <div className="spread">
                  <h2>{trip ? 'Edit trip' : 'Plan a trip'}</h2>
                  {trip && (
                    <button type="button" className="icon" aria-label="Cancel" onClick={cancel}>
                      <X />
                    </button>
                  )}
                </div>
                <fieldset disabled={loading}>
                  <div className="places">
                    <label>
                      <span>From</span>
                      <input
                        required
                        autoFocus={editing}
                        maxLength={100}
                        placeholder="City, state"
                        value={form.origin}
                        onChange={(e) => setForm({ ...form, origin: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>To</span>
                      <input
                        required
                        maxLength={100}
                        placeholder="City, state"
                        value={form.destination}
                        onChange={(e) => setForm({ ...form, destination: e.target.value })}
                      />
                    </label>
                    <button
                      className="icon"
                      type="button"
                      aria-label="Swap locations"
                      onClick={() =>
                        setForm({ ...form, origin: form.destination, destination: form.origin })
                      }
                    >
                      <ArrowDownUp />
                    </button>
                  </div>
                  <div className="pair">
                    <label>
                      Departure, {zone}
                      <span className="field departure">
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
                      <span className="field">
                        <input
                          type="number"
                          required
                          min="0"
                          max="1000000"
                          placeholder="0"
                          value={Number.isNaN(form.load) ? '' : form.load}
                          onChange={(e) => setForm({ ...form, load: e.target.valueAsNumber })}
                        />
                        lb
                      </span>
                    </label>
                  </div>
                  <div className="spacing" role="group" aria-label="Checkpoint spacing">
                    Checkpoint every
                    <div className="tabs">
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
                  <button className="primary">
                    {loading ? (
                      <>
                        <Checking />
                      </>
                    ) : (
                      'Compare routes'
                    )}
                  </button>
                  <button type="button" className="link" onClick={() => load()}>
                    Use the sample trip
                  </button>
                </fieldset>
              </form>
            ) : trip ? (
              <>
                <h2>
                  {trip.origin} <span>to</span> {trip.destination}
                </h2>
                <p>
                  Leaves {date(trip.departure)}, {clock(trip.departure)} {zone}
                  <br />
                  {trip.load.toLocaleString('en-US')} lb,{' '}
                  {trip.sample ? 'sample weather' : 'live forecast'}
                </p>
                <div className="actions">
                  {loading ? (
                    <span className="status" role="status">
                      <Checking />
                    </span>
                  ) : (
                    <>
                      <button
                        ref={editButton}
                        className="secondary"
                        onClick={() => {
                          setError('')
                          setEditing(true)
                        }}
                      >
                        Edit trip
                      </button>
                      {trip.sample && (
                        <button className="link" onClick={() => load(form)}>
                          Get live forecast
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : (
              <span className="status" role="status">
                <Checking />
              </span>
            )}
          </div>
          {trip && !open && (
            <section className="results" aria-label="Route options">
              {trip.routes.length < 3 && (
                <p>
                  The routing service found only {trip.routes.length} distinct{' '}
                  {trip.routes.length === 1 ? 'route' : 'routes'} for this trip.
                </p>
              )}
              {trip.best === null && <strong role="status">{why(trip)}</strong>}
              <div className="routes">
                {trip.routes.map((r, i) => (
                  <article key={i} className={i === selected ? 'selected' : ''}>
                    <button
                      className="route"
                      aria-pressed={selected === i}
                      onClick={() => select(i)}
                    >
                      <span className="spread">
                        <b>{duration(r.duration)}</b>
                        <Risk level={r.peak} />
                      </span>
                      <span className="spread via">
                        <span>
                          Via {r.name}, {Math.round(r.distance)} mi
                        </span>
                        <span>
                          {date(trip.departure + r.duration)}, {clock(trip.departure + r.duration)}
                        </span>
                      </span>
                      <Lane route={r} />
                      {trip.best === i && <strong>Best. {why(trip)}</strong>}
                      <span className="exposed">{exposure(r)}</span>
                    </button>
                    {i === selected && (
                      <button className="more" onClick={() => setModal('details')}>
                        {r.points.length} checkpoints
                        <ChevronRight />
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
          <footer>
            Check truck limits before driving.
            <button className="link" onClick={() => setModal('guide')}>
              Risk guide
            </button>
          </footer>
        </aside>
        {trip ? (
          <TripMap {...{ trip, selected, select, dark }} />
        ) : (
          <div className="map" aria-hidden="true" />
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
