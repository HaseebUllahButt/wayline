export type Pos = [number, number]
export type Weather = [number, number, number]
export type Point = { pos: Pos; mile: number; eta: number; weather: Weather; risk: number }
export type Route = {
  name: string
  line: Pos[]
  points: Point[]
  miles: number[]
  duration: number
  distance: number
  average: number
  peak: number
}
export type Field = { pos: Pos; hourly: Weather[] }[]
export type Form = {
  origin: string
  destination: string
  interval: number
  load: number
  departure: number
}
export type Trip = Form & {
  routes: Route[]
  field: Field
  sample: boolean
  best: number | null
  start: number
}
export const levels = ['Low', 'Moderate', 'High', 'Severe', 'No travel']
export const layers = ['Wind speed', 'Rainfall', 'Snowfall', 'Weather off']
// Start of each heatmap band. The first band shows the corridor in calm weather.
export const scales = [
  [0, 10, 25, 35, 45, 55],
  [0, 0.02, 0.1, 0.25, 0.5, 1],
  [0, 0.1, 0.5, 1, 2, 3],
]
export const clock = (t: number) =>
  new Date(t * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const hourOf = (t: number) =>
  new Date(t * 1000).toLocaleTimeString('en-US', { hour: 'numeric' })
export const zone = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
  .formatToParts()
  .find((p) => p.type === 'timeZoneName')?.value
export function duration(t: number) {
  const m = Math.max(1, Math.round(t / 60))
  return (m >= 60 ? Math.floor(m / 60) + 'h ' : '') + (m % 60) + 'm'
}
export function local(t: number) {
  if (!t) return ''
  const d = new Date(t * 1000)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export const initial: Form = {
  origin: 'Chicago, IL',
  destination: 'Detroit, MI',
  interval: 25,
  load: 35000,
  departure: (Math.floor(Date.now() / 3600000) + 1) * 3600,
}

// Mile reached at each vertex of the route line, scaled to the road distance.
const known = new WeakMap<Route, number[]>()
function milestones(route: Route) {
  const saved = known.get(route)
  if (saved) return saved
  const marks = [0]
  for (let i = 1; i < route.line.length; i++) {
    const [x, y] = route.line[i],
      [u, v] = route.line[i - 1]
    marks.push(marks[i - 1] + Math.hypot((x - u) * Math.cos((y * Math.PI) / 180), y - v))
  }
  const scale = route.distance / (marks.at(-1) || 1)
  const miles = marks.map((m) => m * scale)
  known.set(route, miles)
  return miles
}
// First vertex at or past a mile. Long routes have over 30,000 vertices.
function vertex(marks: number[], mile: number) {
  let low = 1,
    high = marks.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (marks[middle] >= mile) high = middle
    else low = middle + 1
  }
  return low
}
// Part of the route line between two miles.
export function stretch(route: Route, from: number, to: number): Pos[] {
  const marks = milestones(route)
  const at = (mile: number): Pos => {
    const i = vertex(marks, mile)
    const [u, v] = route.line[i - 1],
      [x, y] = route.line[i]
    const f = Math.min(1, Math.max(0, (mile - marks[i - 1]) / (marks[i] - marks[i - 1] || 1)))
    return [u + (x - u) * f, v + (y - v) * f]
  }
  const end = Math.min(to, route.distance)
  return [at(from), ...route.line.slice(vertex(marks, from), vertex(marks, end)), at(end)]
}
// Each checkpoint stands for the road halfway to its neighbors.
export function spans(route: Route) {
  const { points } = route
  return points.map((p, i) => ({
    risk: p.risk,
    from: i ? (points[i - 1].mile + p.mile) / 2 : 0,
    to: i < points.length - 1 ? (p.mile + points[i + 1].mile) / 2 : route.distance,
  }))
}
// Where the truck is at a given time, or nothing before departure and after arrival.
export function truckAt(route: Route, time: number): Pos | undefined {
  const next = route.points.findIndex((p) => p.eta > time)
  if (next < 1) return
  const a = route.points[next - 1],
    b = route.points[next]
  const mile = a.mile + ((b.mile - a.mile) * (time - a.eta)) / (b.eta - a.eta)
  return stretch(route, mile, mile)[0]
}
