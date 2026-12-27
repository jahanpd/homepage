/**
 * The creature, out of its box. Like the one hiding in the icon, it's sculpted from small lit
 * spheres that melt into each other, with no outlines: long fingers, heavy lids, amber eyes.
 */
import { M, type Flat, type Point, type Renderer } from "./gl"
import { clamp, faced, mix } from "./draw"

type P3 = [x: number, y: number, z: number]

/** Follow four points, thinning towards the end, with knuckles. Past `tip` it's paler. */
export function limb(g: Renderer, m: M, points: [P3, P3, P3, P3], from: number, to: number, { count = 16, tip = 0.66, dark = (_: number): number => 0 } = {}) {
	for (let i = 0; i <= count; i++) {
		const t = i / count, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
		const [x, y, z] = [0, 1, 2].map(axis => points.reduce((sum, point, j) => sum + point[axis] * w[j], 0))
		const knuckle = from * 0.13 * (Math.exp(-(((t - 0.42) * 11) ** 2)) + Math.exp(-(((t - 0.72) * 12) ** 2)))
		g.flesh(m.t(x, y, z), mix(from, to, t ** 1.3) + knuckle, t > tip ? "tip" : "skin", dark(t))
	}
}

/** `m` faces you, with its origin at the middle of the head. About 1.3 units from there to the edge. */
export function drawHead(g: Renderer, m: M, { up = 1, clock = 0, look = { x: 0, y: 0 } as Flat, open = 0.8, wide = 0, neck = true, eyes = 1 } = {}) {
	// A thin neck that goes down into the dark.
	if (neck) for (let i = 0; i < 12; i++) g.flesh(m.t(0, -0.75 - i * 0.14, -0.1), 0.6 + i * 0.02, "skin", 0.12 + i * 0.07)
	// A tall skull that narrows to the chin.
	for (let i = 0; i <= 10; i++) { const t = i / 10; g.flesh(m.t(0, mix(0.56, -0.62, t), mix(-0.12, 0.34, t)), mix(1.06, 0.56, t ** 1.5) + 0.1 * Math.sin(t * Math.PI), "skin", mix(-0.07, 0.03, t)) }
	// The corners of a mouth that knows something.
	for (let i = 0; i <= 18; i++) { const t = i / 9 - 1; g.flesh(m.t(t * 0.36, -0.5 + t * t * 0.14, 1.06 - t * t * 0.08), 0.04, "skin", 0.55) }
	for (const side of [-1, 1]) {
		// Sockets, then big eyes, then a brow that lifts in the middle.
		g.flesh(m.t(side * 0.5, 0.2, 0.68), 0.5, "skin", 0.22)
		g.eye(m.t(side * 0.51, 0.2, 0.86), 0.45 * eyes, { x: look.x, y: -look.y, open, wide, lid: -0.02 })
		limb(g, m, [[side * 0.16, 0.74, 0.92], [side * 0.36, 0.94, 0.86], [side * 0.74, 0.86, 0.7], [side * 0.98, 0.36, 0.44]], 0.11, 0.1, { count: 16, tip: 2, dark: () => -0.05 })
	}
	// A crest of things that are nearly fingers.
	for (const i of [-2, 2, -1, 1, 0]) {
		const far = Math.abs(i), long = (1.55 - far * 0.22) * up, sway = Math.sin(clock * 1.7 - far * 0.5) * 0.07 + Math.sin(clock * 1.1 + i) * 0.03
		const x = i * 0.3, y = 1.34 - far * far * 0.1
		limb(g, m, [[x, y, -0.3], [x * 1.4, y + long * 0.5, -0.4], [x * 1.9 + sway, y + long * 0.85, -0.2], [x * 2.35 + sway * 2.4, y + long * (0.98 - far * 0.08), 0.16]], 0.24, 0.11, { count: 24, tip: 0.72 })
	}
}

/** `m` faces you, with its origin at the palm and the fingers pointing up. `grip` curls them. */
export function drawHand(g: Renderer, m: M, { grip = 0, clock = 0, thumb = -1 } = {}) {
	for (const [x, y, r] of [[0, -0.12, 0.33], [-0.16, 0.1, 0.3], [0.16, 0.1, 0.3], [0, 0.12, 0.32]]) g.flesh(m.t(x, y, 0), r, "skin")
	for (let i = 0; i < 4; i++) {
		const f = i - 1.5, long = [0.82, 1, 1.04, 0.86][i], idle = Math.sin(clock * 1.6 - i * 0.8) * 0.06 * (1 - grip)
		const loose: P3[] = [[f * 0.19, 0.2, 0], [f * 0.27, 0.2 + long * 0.5, -0.05], [f * 0.36, 0.25 + long * 0.9, 0.05 + idle], [f * 0.44, 0.2 + long * 1.12, 0.36 + idle * 2]]
		const tight: P3[] = [[f * 0.19, 0.2, 0], [f * 0.25, 0.2 + long * 0.72, -0.02], [f * 0.27, 0.3 + long * 0.8, 0.5], [f * 0.25, 0.24 + long * 0.3, 0.8]]
		limb(g, m, loose.map((at, j) => at.map((v, k) => mix(v, tight[j][k], grip))) as [P3, P3, P3, P3], 0.155, 0.092, { count: 30, tip: mix(0.66, 0.84, grip) })
	}
	limb(g, m, [[thumb * 0.2, -0.1, 0.05], [thumb * 0.55, -0.05, 0.15], [thumb * mix(0.8, 0.6, grip), 0.2, 0.3], [thumb * mix(0.84, 0.36, grip), 0.5, mix(0.4, 0.66, grip)]], 0.17, 0.1, { count: 24, tip: mix(0.66, 0.8, grip) })
}

/** An arm through `points`, close enough together to read as one. It thins, and swells a little where the muscle is. */
export function drawArm(g: Renderer, points: Point[], from: number, to: number, spacing: number) {
	points.forEach(({ x, y, z }, i) => {
		const along = i * spacing, m = new M().t(x, y, z)
		const muscle = 0.035 * Math.sin(along * 1.5) + 0.015 * Math.sin(along * 4.1)
		g.flesh(m, mix(from, to, i / Math.max(1, points.length - 1)) + muscle, "skin", clamp(0.42 - along * 0.16) + 0.02)
		// The shadow it leaves on the page.
		if (i % 5 == 0 && y < 1.4) g.pool(x + 0.16, z + 0.02, 0.5, 0.34, "#120a34", { alpha: 0.42 * (1 - y / 1.6), light: 0.2 })
	})
}

/** An eye looking out of a dark slot. `m` is where it is, and `look` points up for positive y. */
export const drawPeek = (g: Renderer, m: M, radius: number, look: Flat, open = 1) => g.eye(faced(m), radius, { x: look.x, y: -look.y, open: open * 0.82, wide: 0.4, lid: -0.26 })
