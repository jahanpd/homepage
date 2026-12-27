/** Shapes, colours and sums shared by the world and the figures beside the essays. */
import { type Flat, type M, type Point, type Renderer } from "./gl"

export const INK = "#1c134f", ORANGE = "#f36c19", GOLD = "#ffc94a", CREAM = "#fff6e6", STEEL = "#b9c6da"

export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => t * t * (3 - 2 * t)
/** Move towards something at a rate that doesn't depend on the frame rate. */
export const ease = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt)

/** Turns to face whoever is looking. */
export const faced = (m: M) => m.ry(Math.PI / 4)

export function drawRod(g: Renderer, m: M, a: Point, b: Point, width: number, hex: string, light = 0) {
	const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, flat = Math.hypot(x, z)
	g.cube(m.t((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).ry(Math.atan2(x, z)).rx(-Math.atan2(y, flat)).s(width, width, Math.hypot(flat, y)), hex, light)
}
/** Beads along a bent line from a to b, bulging through c. */
export function drawTube(g: Renderer, m: M, a: Point, c: Point, b: Point, from: number, to: number, hex: string, { line = 0.07, count = 12, light = 0 } = {}) {
	for (let i = 0; i <= count; i++) {
		const t = i / count, u = 1 - t
		g.ball(m.t(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z).s(mix(from, to, t)), hex, light, line)
	}
}
export function drawEye(g: Renderer, m: M, radius: number, look: Flat, open = 1, wide = 1) {
	if (open < 0.2) return g.ball(m.s(radius * 0.9, radius * 0.12, radius * 0.7), INK)
	g.ball(m.s(radius, radius * open, radius * 0.7), CREAM, 0.35, 0.05)
	g.ball(m.t(look.x * radius * 0.4, look.y * radius * 0.4 * open, radius * 0.55).s(radius * 0.5 * wide, radius * 0.5 * wide * open, radius * 0.3), INK, -0.1)
}
