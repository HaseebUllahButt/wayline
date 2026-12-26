import L from 'leaflet'
import { type Field, scales, palette } from './trip'

const rgb = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))

// Blend nearby observations without making dense roads look more hazardous.
export function paint(
  map: L.Map,
  canvas: HTMLCanvasElement,
  field: Field,
  layer: number,
  hour: number,
) {
  const cell = 4
  const size = map.getSize()
  const w = (canvas.width = Math.ceil(size.x / cell)),
    h = (canvas.height = Math.ceil(size.y / cell))
  if (layer === 3) return
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(w, h)
  const totals = new Float32Array(w * h),
    weights = new Float32Array(w * h),
    alpha = new Float32Array(w * h)
  const meters = map.distance(
    map.containerPointToLatLng([0, 0]),
    map.containerPointToLatLng([cell, 0]),
  )
  const radius = Math.min(240, Math.max(12, 71000 / meters))
  for (const { pos, hourly } of field) {
    const p = map.latLngToContainerPoint([pos[1], pos[0]]).divideBy(cell)
    const value = hourly[hour][layer]
    for (let y = Math.max(0, Math.floor(p.y - radius)); y <= Math.min(h - 1, p.y + radius); y++) {
      for (let x = Math.max(0, Math.floor(p.x - radius)); x <= Math.min(w - 1, p.x + radius); x++) {
        const d = ((x - p.x) ** 2 + (y - p.y) ** 2) / radius ** 2
        if (d >= 1) continue
        const weight = (1 - d) ** 3 / (d + 0.015),
          i = y * w + x
        weights[i] += weight
        totals[i] += value * weight
        alpha[i] = Math.max(alpha[i], (1 - d) ** 1.6)
      }
    }
  }
  const breaks = scales[layer]
  for (let i = 0; i < weights.length; i++) {
    if (!weights[i]) continue
    const value = totals[i] / weights[i]
    let j = 0
    while (j < 4 && value > breaks[j + 1]) j++
    const f = Math.min(1, (value - breaks[j]) / (breaks[j + 1] - breaks[j]))
    for (let c = 0; c < 3; c++) image.data[4 * i + c] = rgb[j][c] * (1 - f) + rgb[j + 1][c] * f
    image.data[4 * i + 3] = alpha[i] * Math.min(1, value / breaks[1]) * 152
  }
  ctx.putImageData(image, 0, 0)
}
