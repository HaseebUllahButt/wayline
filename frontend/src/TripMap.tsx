import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { createPortal } from 'react-dom'
import { Expand, Minus, Pause, Play, Plus, Truck } from 'lucide-react'
import {
  type Trip,
  type Pos,
  date,
  clock,
  duration,
  hourOf,
  levels,
  layers,
  scales,
  spans,
  stretch,
  truckAt,
  zone,
} from './trip'
import { bands, paint } from './field'

const ll = ([x, y]: Pos): L.LatLngTuple => [y, x]
const hourTicks = [0, 6, 12, 18, 24, 30, 36, 42, 48]
function fit(map: L.Map, trip: Trip) {
  const small = map.getSize().x < 620
  map.fitBounds(L.latLngBounds(trip.routes.flatMap((r) => r.line.map(ll))), {
    paddingTopLeft: small ? [44, 48] : [76, 76],
    paddingBottomRight: small ? [40, 68] : [96, 56],
    maxZoom: 14,
    animate: false,
  })
}

type Props = {
  trip: Trip
  selected: number
  select: (i: number) => void
  dark: boolean
}
export function TripMap({ trip, selected, select, dark }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<L.Map | null>(null)
  const [hour, setHour] = useState(0)
  const [layer, setLayer] = useState(0)
  const [playing, play] = useState(false)
  const [rig] = useState(() => document.createElement('span'))

  useEffect(() => {
    const m = (map.current = L.map(element.current!, {
      zoomControl: false,
      zoomSnap: 0.1,
      zoomDelta: 0.5,
      minZoom: 2,
      maxZoom: 18,
    }))
    m.attributionControl.setPrefix(false)
    const pane = m.createPane('weather')
    pane.style.zIndex = '350'
    pane.style.pointerEvents = 'none'
    pane.appendChild(canvas.current!)
    return () => {
      m.remove()
      map.current = null
    }
  }, [])
  useEffect(() => {
    const m = map.current!
    const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(m)
    return () => {
      base.remove()
    }
  }, [])
  useEffect(() => {
    play(false)
    setHour(0)
    const m = map.current!
    const resize = () => {
      m.invalidateSize()
      fit(m, trip)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element.current!)
    resize()
    return () => observer.disconnect()
  }, [trip])
  useEffect(() => {
    const m = map.current!,
      c = canvas.current!
    let frame = 0
    function draw() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]))
        c.style.width = m.getSize().x + 'px'
        c.style.height = m.getSize().y + 'px'
        paint(m, c, trip.field, layer, hour, dark)
      })
    }
    m.on('moveend resize', draw)
    draw()
    return () => {
      cancelAnimationFrame(frame)
      m.off('moveend resize', draw)
    }
  }, [layer, hour, trip, dark])
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setHour((h) => (h + 1) % 49), 650)
    return () => clearInterval(timer)
  }, [playing])
  useEffect(() => {
    const m = map.current!,
      group = L.layerGroup().addTo(m)
    const indices = trip.routes
      .map((_, i) => i)
      .filter((i) => i !== selected)
      .concat(selected)
    for (const i of indices) {
      const r = trip.routes[i],
        on = i === selected,
        path = r.line.map(ll)
      const draw = (line: L.LatLngTuple[], weight: number, className: string) =>
        L.polyline(line, {
          weight,
          className,
          opacity: 1,
          interactive: false,
          smoothFactor: 0.4,
        }).addTo(group)
      draw(path, on ? 12 : 7, 'casing')
      draw(path, on ? 6 : 3, on ? 'road on' : 'road')
      for (const s of spans(r)) {
        if (!s.risk) continue
        const part = stretch(r, s.from, s.to).map(ll)
        draw(part, on ? 6 : 3, 'road r' + s.risk)
        if (s.risk === 4) draw(part, on ? 6 : 3, 'road barred')
      }
      L.polyline(path, { weight: 26, opacity: 0 })
        .on('click', () => select(i))
        .addTo(group)
      if (!on) continue
      r.points.forEach((p, j) => {
        if (!j || j === r.points.length - 1) return
        const [wind, rain, snow] = p.weather
        L.circleMarker(ll(p.pos), {
          radius: 2.2,
          className: 'stop',
          interactive: false,
        }).addTo(group)
        L.circleMarker(ll(p.pos), { radius: 14, opacity: 0, fillOpacity: 0 })
          .bindPopup(
            '<b>' +
              levels[p.risk] +
              (p.risk < 4 ? ' risk' : '') +
              '</b><p>Mile ' +
              Math.round(p.mile) +
              ', ' +
              date(p.eta) +
              ', ' +
              clock(p.eta) +
              ' ' +
              zone +
              '</p><dl><dt>Wind</dt><dd>' +
              wind.toFixed(1) +
              ' mph</dd><dt>Rain</dt><dd>' +
              +rain.toFixed(3) +
              ' in/hr</dd><dt>Snow</dt><dd>' +
              +snow.toFixed(3) +
              ' in/hr</dd></dl>',
            { autoPanPaddingTopLeft: [16, 16], autoPanPaddingBottomRight: [72, 16] },
          )
          .addTo(group)
      })
    }
    const r = trip.routes[selected]
    const ends = [r.line[0], r.line.at(-1)!]
    ends.forEach((p, i) => {
      const name = (i ? trip.destination : trip.origin).split(',')[0]
      const label = document.createElement('b')
      label.textContent = name
      const icon = L.divIcon({ className: 'pin', html: label, iconSize: [0, 0] })
      L.marker(ll(p), { icon, title: name, interactive: false, zIndexOffset: 600 }).addTo(group)
    })
    // Set each travel time on its own road, clear of the other labels and routes.
    function labels() {
      group.eachLayer((l) => {
        if (l instanceof L.Marker && l.options.title === 'Route time') group.removeLayer(l)
      })
      const size = m.getSize()
      const at = (p: Pos) => m.latLngToContainerPoint(ll(p))
      const roads = trip.routes.map((r) =>
        Array.from({ length: 81 }, (_, k) => at(stretch(r, 0, (r.distance * k) / 80).at(-1)!)),
      )
      const road = roads[selected]
      const length = road.reduce((sum, p, k) => sum + (k ? p.distanceTo(road[k - 1]) : 0), 0)
      const dense = length / trip.routes[selected].points.length < 7
      element.current!.classList.toggle('dense', dense)
      const used = ends.map((p) => at(p).subtract([0, 14]))
      const stops = trip.routes[selected].points.map((p) => at(p.pos))
      for (const i of [...indices].reverse()) {
        const on = i === selected
        const spots = roads[i]
          .map((pt, k) => ({ pt, off: Math.abs(k - 40) }))
          .sort((a, b) => a.off - b.off)
          .map(({ pt }) => pt)
          .filter(
            (pt) =>
              pt.x > 44 &&
              pt.x < size.x - (size.x < 620 ? 44 : 104) &&
              pt.y > 24 &&
              pt.y < size.y - 24 &&
              used.every((u) => Math.abs(u.x - pt.x) > 84 || Math.abs(u.y - pt.y) > 38) &&
              roads.every((road, j) => j === i || road.every((q) => q.distanceTo(pt) > 24)),
          )
        // Leave checkpoints on the chosen route uncovered when there is room.
        const clear = (pt: L.Point) =>
          stops.every((q) => Math.abs(q.x - pt.x) > 38 || Math.abs(q.y - pt.y) > 20)
        const spot = (on && spots.find(clear)) || spots[0]
        if (!spot) continue
        used.push(spot)
        const icon = L.divIcon({
          className: 'time ' + (on ? 'on' : ''),
          html: '<span>' + duration(trip.routes[i].duration) + '</span>',
          iconSize: [72, 44],
        })
        L.marker(m.containerPointToLatLng(spot), { icon, title: 'Route time' })
          .on('click', () => select(i))
          .addTo(group)
      }
    }
    labels()
    m.on('moveend resize', labels)
    return () => {
      m.off('moveend resize', labels)
      group.remove()
    }
  }, [selected, trip, select])
  const stamp = trip.start + hour * 3600
  const truck = layer === 3 ? undefined : truckAt(trip.routes[selected], stamp)
  const [lng, lat] = truck ?? []
  useEffect(() => {
    if (lat === undefined || lng === undefined) return
    const icon = L.divIcon({ className: 'rig', html: rig, iconSize: [30, 30] })
    const marker = L.marker([lat, lng], { icon, interactive: false, zIndexOffset: 900 })
    marker.addTo(map.current!)
    return () => {
      marker.remove()
    }
  }, [lat, lng, rig])
  return (
    <section className="map" aria-label="Routes and weather">
      <div className="canvas">
        <div className="leaflet" ref={element} />
        <canvas ref={canvas} className="weather leaflet-zoom-hide" aria-hidden="true" />
        {createPortal(<Truck />, rig)}
        <div className="zoom">
          <button className="icon" aria-label="Zoom in" onClick={() => map.current!.zoomIn()}>
            <Plus />
          </button>
          <button className="icon" aria-label="Zoom out" onClick={() => map.current!.zoomOut()}>
            <Minus />
          </button>
          <button
            className="icon"
            aria-label="Fit routes"
            title="Fit routes"
            onClick={() => fit(map.current!, trip)}
          >
            <Expand />
          </button>
        </div>
      </div>
      <div className="strip">
        <div className="tabs" role="group" aria-label="Weather layer">
          {['Wind', 'Rain', 'Snow', 'Off'].map((name, i) => (
            <button
              key={name}
              aria-label={layers[i]}
              aria-pressed={layer === i}
              onClick={() => {
                setLayer(i)
                if (i === 3) play(false)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {layer !== 3 && (
          <>
            <button
              className="play"
              aria-label={playing ? 'Pause forecast' : 'Play forecast'}
              onClick={() => play(!playing)}
            >
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <b className="now">
              {date(stamp)}, {clock(stamp)}
            </b>
            <div className="track">
              <input
                type="range"
                aria-label="Forecast hour"
                aria-valuetext={date(stamp) + ', ' + clock(stamp)}
                min="0"
                max="48"
                value={hour}
                style={{ '--percent': (hour / 48) * 100 + '%' } as React.CSSProperties}
                onChange={(e) => {
                  play(false)
                  setHour(+e.target.value)
                }}
              />
              <div aria-hidden="true">
                {hourTicks.map((t) => (
                  <span key={t}>{hourOf(trip.start + t * 3600)}</span>
                ))}
              </div>
            </div>
            <div className="scale" aria-label={layers[layer] + ' scale'} role="group">
              {scales[layer].map((n, i) => (
                <span key={n}>
                  <i style={{ background: `rgba(${bands(dark)[i]})` }} />
                  {n}
                </span>
              ))}
              <span>{layer === 0 ? 'mph' : 'in/hr'}</span>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
