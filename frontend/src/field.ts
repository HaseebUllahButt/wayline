import L from 'leaflet'
import { type Field, scales } from './trip'

// One cold hue for weather strength. Warm colors belong to route risk only.
const night = [
  [54, 80, 100, 0.26],
  [64, 100, 124, 0.38],
  [78, 126, 154, 0.52],
  [108, 160, 188, 0.62],
  [152, 197, 218, 0.7],
  [208, 232, 242, 0.8],
]
const day = [
  [184, 210, 226, 0.34],
  [158, 196, 218, 0.42],
  [112, 164, 198, 0.52],
  [66, 126, 172, 0.58],
  [34, 88, 138, 0.66],
  [14, 50, 92, 0.76],
]
export const bands = (dark: boolean) => (dark ? night : day)

// Blend nearby observations without making dense roads look more hazardous,
// then draw the result as stepped bands like a weather chart.
export function paint(
  map: L.Map,
  canvas: HTMLCanvasElement,
  field: Field,
  layer: number,
  hour: number,
  dark: boolean,
) {
  const fine = 2,
    step = 5
  const size = map.getSize()
  const w = (canvas.width = Math.ceil(size.x / fine)),
    h = (canvas.height = Math.ceil(size.y / fine))
  if (layer === 3) return
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(w, h)
  const cell = fine * step
  const meters = map.distance(
    map.containerPointToLatLng([0, 0]),
    map.containerPointToLatLng([cell, 0]),
  )
  const radius = Math.max(48 / cell, 85000 / meters)
  const points = field.map(({ pos, hourly }) => {
    const p = map.latLngToContainerPoint([pos[1], pos[0]]).divideBy(cell)
    return [p.x, p.y, hourly[hour][layer]]
  })
  // Weather changes slowly, so sample a coarse grid and interpolate between its nodes.
  const gw = Math.ceil(w / step) + 2,
    gh = Math.ceil(h / step) + 2
  const values = new Float32Array(gw * gh),
    weights = new Float32Array(gw * gh),
    cover = new Float32Array(gw * gh)
  // Visit only the nodes near each observation. This keeps the slider smooth.
  for (const [px, py, value] of points)
    for (let y = Math.max(0, Math.ceil(py - radius)); y < Math.min(gh, py + radius); y++)
      for (let x = Math.max(0, Math.ceil(px - radius)); x < Math.min(gw, px + radius); x++) {
        const d = ((x - px) ** 2 + (y - py) ** 2) / radius ** 2
        if (d >= 1) continue
        const k = (1 - d) ** 3 / (d + 0.12)
        const i = y * gw + x
        values[i] += value * k
        weights[i] += k
        cover[i] += (1 - d) ** 2
      }
  for (let i = 0; i < values.length; i++) {
    if (weights[i]) values[i] /= weights[i]
    cover[i] = Math.min(1, cover[i] * 2.2)
  }
  const breaks = scales[layer],
    steps = bands(dark)
  const read = (grid: Float32Array, i: number, fx: number, fy: number) =>
    (grid[i] * (1 - fx) + grid[i + 1] * fx) * (1 - fy) +
    (grid[i + gw] * (1 - fx) + grid[i + gw + 1] * fx) * fy
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x / step),
        gy = Math.floor(y / step),
        i = gy * gw + gx
      const shown = read(cover, i, x / step - gx, y / step - gy)
      if (!shown) continue
      const value = read(values, i, x / step - gx, y / step - gy)
      const slope =
        (Math.abs(values[i + 1] - values[i]) + Math.abs(values[i + gw] - values[i])) / step
      const soft = Math.max(slope, breaks[1] / 1000)
      let level = 1
      for (let n = 1; n < breaks.length; n++)
        level += Math.min(1, Math.max(0, (value - breaks[n]) / soft + 0.5))
      const lower = Math.max(0, Math.ceil(level) - 2),
        upper = Math.ceil(level) - 1,
        f = level - upper
      const a = steps[lower],
        b = steps[upper],
        o = 4 * (y * w + x)
      for (let c = 0; c < 3; c++) image.data[o + c] = a[c] * (1 - f) + b[c] * f
      const alpha = upper ? a[3] * (1 - f) + b[3] * f : b[3] * f
      image.data[o + 3] = alpha * shown * 255
    }
  ctx.putImageData(image, 0, 0)
}
