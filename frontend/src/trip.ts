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
export const colors = ['#129660', '#e8ab17', '#f17424', '#db3246', '#751831']
export const layers = ['Wind speed', 'Rainfall', 'Snowfall', 'Weather off']
export const scales = [
  [0, 15, 25, 35, 45, 55],
  [0, 0.05, 0.1, 0.25, 0.5, 1],
  [0, 0.25, 0.5, 1, 2, 3],
]
export const palette = ['#a8ddfb', '#52b9ee', '#23c6a3', '#fbcd45', '#ff8637', '#ec394c']
export const clock = (t: number) =>
  new Date(t * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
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
