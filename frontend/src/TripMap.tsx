import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import {
  CloudRain,
  Expand,
  Layers,
  List,
  Minus,
  Pause,
  Play,
  Plus,
  Snowflake,
  Wind,
} from 'lucide-react'
import {
  type Trip,
  type Pos,
  date,
  clock,
  duration,
  colors,
  levels,
  layers,
  scales,
  palette,
  zone,
} from './trip'
import { paint } from './field'

const ll = ([x, y]: Pos): L.LatLngTuple => [y, x]
const hourTicks = [0, 6, 12, 18, 24, 30, 36, 42, 48]
function fit(map: L.Map, trip: Trip) {
  const mobile = map.getSize().x <= 900
  const rail = mobile ? 0 : document.querySelector('aside')!.getBoundingClientRect().right
  map.fitBounds(L.latLngBounds(trip.routes.flatMap((r) => r.line.map(ll))), {
    paddingTopLeft: [mobile ? 45 : rail + 84, mobile ? 100 : 140],
    paddingBottomRight: [mobile ? 91 : 107, mobile ? 168 : 178],
    maxZoom: 14,
    animate: false,
  })
}

type Props = {
  trip: Trip
  selected: number
  select: (i: number) => void
  dark: boolean
  details: () => void
}
export function TripMap({ trip, selected, select, dark, details }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<L.Map | null>(null)
  const [hour, setHour] = useState(0)
  const [layer, setLayer] = useState(0)
  const [playing, play] = useState(false)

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
  }, [dark])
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
        paint(m, c, trip.field, layer, hour)
      })
    }
    m.on('moveend resize', draw)
    draw()
    return () => {
      cancelAnimationFrame(frame)
      m.off('moveend resize', draw)
    }
  }, [layer, hour, trip])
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
      L.polyline(path, {
        color: '#fff',
        weight: on ? 10 : 8,
        opacity: 0.94,
        interactive: false,
      }).addTo(group)
      L.polyline(path, { color: on ? '#154bd3' : '#60778a', weight: on ? 6 : 4.5, opacity: 1 })
        .on('click', () => select(i))
        .addTo(group)
      r.points.forEach((p, j) => {
        if (!j || j === r.points.length - 1) return
        const marker = L.circleMarker(ll(p.pos), {
          radius: on ? 5 : 3.7,
          weight: on ? 2 : 1.6,
          color: 'white',
          fillOpacity: 1,
          fillColor: colors[p.risk],
        })
        const [wind, rain, snow] = p.weather
        marker
          .bindPopup(
            '<b>Mile ' +
              Math.round(p.mile) +
              ' · ' +
              levels[p.risk] +
              '</b><br>ETA ' +
              date(p.eta) +
              ', ' +
              clock(p.eta) +
              ' ' +
              zone +
              '<br>Wind ' +
              wind.toFixed(1) +
              ' mph<br>Rain ' +
              rain.toFixed(3) +
              ' in/hr<br>Snow ' +
              snow.toFixed(3) +
              ' in/hr',
            {
              autoPanPaddingTopLeft: [m.getSize().x > 900 ? 405 : 15, 85],
              autoPanPaddingBottomRight: [65, 170],
            },
          )
          .addTo(group)
      })
    }
    const r = trip.routes[selected]
    ;[r.line[0], r.line.at(-1)!].forEach((p, i) => {
      const name = (i ? trip.destination : trip.origin).split(',')[0]
      const label = document.createElement('div')
      const city = document.createElement('b')
      city.textContent = name
      const letter = document.createElement('span')
      letter.textContent = i ? 'B' : 'A'
      label.append(letter, city)
      const icon = L.divIcon({
        className:
          'pin ' +
          (i ? 'end ' : '') +
          (p[0] > r.line[i ? 0 : r.line.length - 1][0] ? 'right-pin' : ''),
        html: label,
        iconSize: [0, 0],
      })
      L.marker(ll(p), { icon, title: name, zIndexOffset: 600 }).addTo(group)
    })
    // Keep time labels separate when the routes share long sections of road.
    function labels() {
      group.eachLayer((l) => {
        if (l instanceof L.Marker && l.options.title === 'Route time') group.removeLayer(l)
      })
      const used: L.Point[] = []
      for (const i of [...indices].reverse()) {
        const r = trip.routes[i],
          on = i === selected
        if (!on && m.getSize().x < 530) continue
        let spot: L.Point | undefined
        for (const f of [0.46, 0.61, 0.32, 0.72, 0.23, 0.82]) {
          const anchor = m.latLngToContainerPoint(ll(r.line[Math.floor(r.line.length * f)]))
          for (const dy of [-32, 32]) {
            const pt = anchor.add([0, dy])
            if (pt.x < 49 || pt.x > m.getSize().x - 80 || pt.y < 80 || pt.y > m.getSize().y - 160)
              continue
            if (used.some((u) => Math.abs(u.x - pt.x) < 94 && Math.abs(u.y - pt.y) < 52)) continue
            spot = pt
            break
          }
          if (spot) break
        }
        if (!spot) continue
        used.push(spot)
        const icon = L.divIcon({
          className: 'map-time ' + (on ? 'current' : ''),
          html: duration(r.duration),
          iconSize: [82, 32],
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
  return (
    <section className="map" aria-label="Routes and weather">
      <div className="leaflet" ref={element} />
      <canvas ref={canvas} className="weather" aria-hidden="true" />
      <div className="map-content">
        <div className="map-top">
          <div className="layers float">
            {[Wind, CloudRain, Snowflake, Layers].map((Icon, i) => (
              <button
                key={i}
                title={layers[i]}
                aria-label={layers[i]}
                aria-pressed={layer === i}
                onClick={() => {
                  setLayer(i)
                  if (i === 3) play(false)
                }}
              >
                <Icon />
                <span>{['Wind', 'Rain', 'Snow', 'Off'][i]}</span>
              </button>
            ))}
          </div>
          <button className="float textbtn" onClick={details}>
            <List />
            Checkpoints
          </button>
        </div>
        <div className="map-buttons">
          <div className="float">
            <button className="icon" aria-label="Zoom in" onClick={() => map.current!.zoomIn()}>
              <Plus />
            </button>
            <button className="icon" aria-label="Zoom out" onClick={() => map.current!.zoomOut()}>
              <Minus />
            </button>
          </div>
          <button
            className="icon float"
            aria-label="Fit routes"
            onClick={() => fit(map.current!, trip)}
          >
            <Expand />
          </button>
        </div>
        <div className="dock">
          <div className="legend float">
            {levels.map((name, i) => (
              <span key={name}>
                <i style={{ background: colors[i] }} />
                {name}
              </span>
            ))}
          </div>
          {layer !== 3 && (
            <div className="timeline">
              <button
                className="icon"
                aria-label={playing ? 'Pause forecast' : 'Play forecast'}
                onClick={() => play(!playing)}
              >
                {playing ? <Pause /> : <Play fill="currentColor" />}
              </button>
              <div className="forecast">
                <b>
                  {date(stamp)}, {clock(stamp)}
                </b>
                <span>
                  {trip.sample ? 'Sample' : 'Forecast'} · {zone}
                </span>
              </div>
              <div className="track">
                <input
                  type="range"
                  aria-label="Forecast hour"
                  min="0"
                  max="48"
                  value={hour}
                  style={{ '--percent': (hour / 48) * 100 + '%' } as React.CSSProperties}
                  onChange={(e) => {
                    play(false)
                    setHour(+e.target.value)
                  }}
                />
                <div>
                  {hourTicks.map((t) => (
                    <span key={t}>{t ? '+' + t + 'h' : '0h'}</span>
                  ))}
                </div>
              </div>
              <div className="scale">
                <span>
                  {layers[layer]} · {layer === 0 ? 'mph' : 'in/hr'}
                </span>
                <div style={{ background: 'linear-gradient(90deg,' + palette.join(',') + ')' }} />
                <div>
                  {scales[layer].map((n) => (
                    <span key={n}>{n}</span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
