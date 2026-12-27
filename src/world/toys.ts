/**
 * What happens when you open each box. Every toy works three ways: pulling or pressing on
 * the thing itself, tapping it, or using its button, which is also how the keyboard does it.
 */
import { M, flatten, type Flat, type Point, type Renderer } from "./gl"
import type { Project } from "./projects"

export const INK = "#1c134f", ORANGE = "#f36c19", GOLD = "#ffc94a", CREAM = "#fff6e6", STEEL = "#b9c6da"

export type ToyData = {
	/** Real notes and the links between them, for the beads. */
	notes: { id: string, title: string }[]
	links: [number, number][]
	papers: number
}
export type Frame = {
	g: Renderer
	/** The middle of the box, on the floor. */
	m: M
	size: number
	time: number
	dt: number
	/** 0 shut, 1 open. */
	open: number
	/** Is this the box being looked at? */
	focus: boolean
	/** Pressing on the toy right now. */
	held: boolean
	/** The pointer, in units from the middle of the box, y up. */
	pointer: Flat
	/** How far the pointer has been dragged since it went down. */
	pull: Flat
	still: boolean
}
export type Say = (text: string, href?: string) => void
export type Toy = {
	/** What the button says. */
	verb(): string
	act(): void
	/** Pressed on the box itself. */
	press?(at: Flat): void
	release?(): void
	/** Draw a frame. May return where the hand should be holding on. */
	draw(frame: Frame): Point | void
	/** Somewhere better to look than the whole box, relative to its middle, and how much closer. */
	focus?(): { x: number, y: number, z: number, closer: number } | null
	/** Open straight to one of the projects inside. */
	show?(id: string): void
	/** Forget everything. Called when you leave. */
	reset?(): void
}
/** Lets the chest tell the world which drawer is open. */
export type Host = { say: Say, buzz: () => void, show: (id: string | null) => void }

export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => t * t * (3 - 2 * t)
/** Move towards something at a rate that doesn't depend on the frame rate. */
export const ease = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt)
const spring = (s: { at: number, speed: number }, to: number, dt: number, stiff = 160, damp = 15) => {
	s.speed += ((to - s.at) * stiff - s.speed * damp) * dt
	s.at += s.speed * dt
	return s.at
}
/** Same convention as `flatten`, but y up, to compare with the pointer. */
const seen = (x: number, y: number, z: number): Flat => { const p = flatten(x, y, z); return { x: p.x, y: -p.y } }
const near = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.y - b.y)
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

/** The two halves every box is made of, drawn like the icon. The lid goes wherever `lid` puts it. */
export function drawBox(g: Renderer, m: M, size: number, [main, pale, accent]: string[], { lid = m, open = 0, hollow = true, eyes = 0, look = { x: 0, y: 0 } as Flat } = {}) {
	const base = size * 0.38, gap = size * 0.24, top = size * 0.38, wall = size * 0.12
	g.cube(m.t(0, base / 2, 0).s(size, base, size), main)
	g.cube(m.t(0, base * 0.5, 0).s(size * 1.015, base * 0.26, size * 1.015), accent)
	if (hollow) g.cube(m.t(0, base, 0).s(size - wall * 2, 0.04, size - wall * 2), INK, -0.5)
	if (open < 0.02) g.cube(m.t(0, base + gap / 2, 0).s(size * 0.72, gap, size * 0.72), INK, -0.4)
	const l = lid.t(0, base + gap, 0)
	g.cube(l.t(0, top / 2, 0).s(size, top, size), main)
	g.cube(l.t(0, top + 0.01, 0).s(size * 0.86, 0.05, size * 0.86), pale)
	// Notches, and the two slots that are always eyes.
	for (const [x, z] of [[-0.34, -0.34], [0.34, 0.34]]) g.cube(l.t(x * size * 0.86, top + 0.03, z * size * 0.86).s(size * 0.1, 0.05, size * 0.1), main, -0.1)
	const slots: [number, number, number, number][] = [[-0.06, 0.26, 0.15, 0.3], [0.26, -0.06, 0.3, 0.15]]
	for (const [x, z, w, d] of slots) {
		g.cube(l.t(x * size, top + 0.03, z * size).s(w * size, 0.06, d * size), INK, -0.3)
		if (eyes > 0.2) drawEye(g, faced(l.t(x * size, top + 0.05, z * size)).rx(-0.85), size * 0.105, look, eyes)
	}
	return base
}
/** A lid that lifts off and settles behind the box. */
const lidAway = (m: M, size: number, t: number) => {
	const k = smooth(clamp(t))
	return m.t(-size * 0.78 * k, Math.sin(k * Math.PI) * size * 0.7 - size * 0.62 * k + size * 0.12 * k, -size * 0.78 * k).ry(k * 0.18)
}

/** Barwon Ressies: the lid is too heavy for one. */
function heavy({ say, buzz }: Host, { colors }: Project): Toy {
	const crew = [[0.2, 1.12, GOLD], [1.12, 0.2, CREAM], [-0.72, 1.02, "#e08a97"], [1.02, -0.72, GOLD], [-1.12, 0.3, CREAM]] as [number, number, string][]
	let hands = 0, wait = 0, off = 0, strain = 0
	const out = crew.map(() => ({ at: 0, speed: 0 }))
	const join = () => {
		if (hands >= crew.length) return
		hands++
		buzz()
		say(["Too heavy.", "Nearly.", "Bit more.", "Bit more.", "Easier together."][hands - 1])
	}
	return {
		verb: () => hands < crew.length ? hands ? "Get another hand" : "Lift the lid" : "Put it back",
		act() { if (hands < crew.length) join(); else this.reset!() },
		press: () => { wait = 0; if (hands < crew.length) join() },
		reset: () => { hands = 0; wait = 0; off = Math.min(off, 1) },
		draw({ g, m, size, time, dt, held, still, focus }) {
			if (held && focus) { wait += dt; if (wait > 0.55) { wait = 0; join() } }
			const free = hands == crew.length
			off = ease(off, free ? 1 : 0, free ? 3.2 : 6, dt)
			strain = ease(strain, hands / crew.length, 8, dt)
			const shake = still || free || !hands ? 0 : Math.sin(time * 46) * 0.035 * (1 - strain * 0.5)
			const lift = strain * size * 0.16 * (1 - off)
			const base = drawBox(g, m, size, colors, { open: strain, lid: lidAway(m.t(shake, lift, -shake), size, off) })
			if (off > 0.05) {
				// Inside: a table's worth of people, all talking.
				for (let i = 0; i < 9; i++) {
					const x = (i % 3 - 1) * size * 0.24, z = (Math.floor(i / 3) - 1) * size * 0.24
					const y = base + off * (0.45 + (still ? 0 : 0.14 * Math.abs(Math.sin(time * 3 + i * 1.9))))
					g.ball(m.t(x, y - 0.32, z).s(0.3, 0.36, 0.3), [GOLD, CREAM, "#e08a97"][i % 3], 0, 0.05)
					g.ball(m.t(x, y + 0.12, z).s(0.2), ["#8a5a3c", "#f1c7a3", "#c98d62", "#5b3a28"][i % 4], 0.05, 0.05)
				}
			}
			crew.forEach(([x, z, hex], i) => {
				const k = spring(out[i], i < hands ? 1 : 0, dt)
				if (k < 0.03) return
				const wave = free ? Math.sin(time * 7 + i) * 0.35 * (still ? 0 : 1) : 0
				const rim = size * 0.62 + lift
				const root = { x: x * size * 0.95, y: 0, z: z * size * 0.95 }
				const tip = free
					? { x: x * size * 0.92 + wave, y: (rim + 0.9) * k, z: z * size * 0.92 - wave }
					: { x: mix(x * size * 0.95, x * size * 0.56, k), y: rim * k, z: mix(z * size * 0.95, z * size * 0.56, k) }
				drawTube(g, m, root, { x: x * size * 1.05, y: rim * 0.7 * k, z: z * size * 1.05 }, tip, 0.3, 0.2, hex, { count: 20 })
				const palm = faced(m.t(tip.x, tip.y, tip.z)).rz(-wave)
				g.ball(palm.s(0.42, 0.4, 0.3), hex, 0.05, 0.08)
				for (const f of [-1, 0, 1]) g.ball(palm.t(f * 0.3, free ? 0.46 - Math.abs(f) * 0.08 : 0.3, 0.12).s(0.17, free ? 0.24 : 0.17, 0.17), hex, 0.15, 0.08)
				g.ball(palm.t(tip.x > tip.z ? -0.46 : 0.46, 0.05, 0.1).s(0.17), hex, 0.15, 0.08)
			})
			if (!free) return { x: m.at().x + size * 0.5, y: size * 0.62 + lift, z: m.at().z + size * 0.5 }
		},
	}
}

/** Surgical Teaching Hub: three drawers that only open in the right order. */
function drawers({ say, buzz }: Host, { colors: [main, pale, accent] }: Project): Toy {
	const names = ["History", "Examination", "Management"]
	const out = names.map(() => ({ at: 0, speed: 0 })), rattle = [0, 0, 0]
	let done = 0, height = 1, step = 1
	const open = (i: number) => {
		if (i < done) return say(`${names[i]}. Done.`)
		if (i > done) { rattle[i] = 1; return say(`${names[done]} first.`) }
		done++
		buzz()
		say(i == 2 ? "Management. Now you can do something." : `${names[i]}.`)
	}
	return {
		verb: () => done < 3 ? `Open ${names[done].toLowerCase()}` : "Shut the drawers",
		act: () => { if (done < 3) open(done); else { done = 0; say("Next patient.") } },
		press: at => {
			const distances = out.map((drawer, i) => near(at, seen(0, height - step * (i + 0.5), step * 1.6 + drawer.at * (1.05 + i * 0.85))))
			open(distances.indexOf(Math.min(...distances)))
		},
		reset: () => { done = 0 },
		draw({ g, m, size, dt, time, still }) {
			height = size * 1.02; step = height / 3
			g.cube(m.t(0, height / 2, 0).s(size, height, size), main, -0.12)
			g.cube(m.t(0, height + 0.06, 0).s(size * 1.05, 0.14, size * 1.05), pale)
			g.cube(m.t(size * 0.1, height + 0.15, 0).s(size * 0.3, 0.06, size * 0.44), accent)
			names.forEach((_, i) => {
				rattle[i] = ease(rattle[i], 0, 5, dt)
				const jiggle = still ? 0 : Math.sin(time * 50) * rattle[i] * 0.09
				const pulled = spring(out[i], i < done ? 1 : 0, dt, 130, 14) * (1.05 + i * 0.85) + jiggle + rattle[i] * 0.12
				const y = height - step * (i + 0.5), front = size / 2 + pulled
				const d = m.t(0, y, front)
				if (pulled > 0.1) {
					g.cube(d.t(0, -step * 0.34, -pulled / 2).s(size * 0.84, step * 0.12, pulled), pale, -0.1)
					for (const side of [-1, 1]) g.cube(d.t(side * size * 0.42, -step * 0.1, -pulled / 2).s(0.09, step * 0.5, pulled), pale, -0.05)
					const inside = d.t(0, -step * 0.2, -pulled * 0.45)
					if (i == 0) {
						// What the patient told you.
						g.cube(inside.s(size * 0.56, 0.06, pulled * 0.6), "#ffffff", 0.2)
						for (let l = 0; l < 4; l++) g.cube(inside.t(l == 3 ? -0.2 : 0, 0.05, (l - 1.5) * pulled * 0.13).s(size * (l == 3 ? 0.3 : 0.44), 0.03, 0.06), INK, -0.2)
					} else if (i == 1) {
						// Something to listen with.
						for (let k = 0; k < 14; k++) {
							const a = k / 13 * Math.PI * 1.6
							g.ball(inside.t(Math.cos(a) * size * 0.24, 0.12, Math.sin(a) * pulled * 0.26).s(0.1), INK, 0, 0)
						}
						g.ball(inside.t(size * 0.25, 0.16, 0).s(0.24, 0.12, 0.24), STEEL, 0.1, 0.05)
					} else {
						// And, last of all, something to cut with.
						g.cube(inside.t(-0.25, 0.1, 0).ry(1.1).s(0.16, 0.1, 1.1), STEEL)
						g.cube(inside.t(0.45, 0.1, 0.33).ry(1.1).s(0.2, 0.05, 0.5), "#ffffff", 0.2)
					}
				}
				g.cube(d.s(size * 0.94, step * 0.86, 0.16), main, 0.12)
				g.cube(d.t(0, step * 0.05, 0.09).s(size * 0.8, step * 0.6, 0.05), pale, 0.1)
				g.ball(d.t(0, 0.05, 0.2).s(0.17), i < done ? accent : INK, 0, 0.05)
			})
			if (done == 3) return
			const i = done, p = m.at()
			return { x: p.x, y: height - step * (i + 0.5), z: p.z + size / 2 + 0.45 + out[i].at * (1.05 + i * 0.85) }
		},
	}
}

/** The forceps from the idle, drawn in the drawer or in a thieving hand. */
export function drawForceps(g: Renderer, m: M, gap = 0.16) {
	for (const side of [-1, 1]) {
		drawRod(g, m, { x: 0, y: 0, z: 1.15 }, { x: side * (gap + 0.07), y: 0, z: 0.2 }, 0.11, STEEL)
		drawRod(g, m, { x: side * (gap + 0.07), y: 0, z: 0.2 }, { x: side * gap * 0.45, y: 0, z: -1.1 }, 0.09, STEEL, 0.1)
	}
}

/** JCPD.AI: one chest, two drawers that run on the same works. */
function chest({ say, buzz, show }: Host, { colors: [main, pale, ink] }: Project): Toy {
	type Side = "broomhilda" | "debakey"
	let open: Side | null = null, tug = 0, theft = -1, snatched = false, dragging = false, thickness = 1
	const left = { at: 0, speed: 0 }, right = { at: 0, speed: 0 }
	const pull = (side: Side | null) => { open = side; tug = 0; theft = -1; snatched = false; buzz(); show(side) }
	const steal = () => {
		if (snatched || theft >= 0) { theft = -1; snatched = false; return say("It put them back. For now.") }
		theft = 0
		say("Does she find it? We're not telling.")
	}
	return {
		verb: () => !open ? "Pull a drawer" : open == "broomhilda" ? "Take the note" : snatched ? "Ask for them back" : "Pick up the forceps",
		act() { if (!open) pull("broomhilda"); else if (open == "broomhilda") { tug = 1; say("The notes stay here.") } else steal() },
		press(at) {
			const l = near(at, seen(0, thickness * 0.35, thickness * 0.6 + left.at * 1.9)), r = near(at, seen(thickness * 0.6 + right.at * 1.9, thickness * 0.35, 0))
			const side: Side = l < r ? "broomhilda" : "debakey"
			if (open != side) pull(side)
			else if (side == "broomhilda") dragging = true
			else steal()
		},
		release() { if (dragging && tug > 0.25) say("The notes stay here."); dragging = false },
		show: id => { if (open != id) pull(id as Side) },
		focus: () => open == "broomhilda" ? { x: 0, y: thickness * 0.38, z: thickness * 0.8, closer: 1.45 } : open == "debakey" ? { x: thickness * 0.8, y: thickness * 0.38, z: 0, closer: 1.45 } : null,
		reset: () => { open = null; theft = -1; snatched = false; dragging = false },
		draw({ g, m, size, dt, time, pull: drag, held, still, focus }) {
			thickness = size
			// Pull either one and the other comes a little way too.
			const l = spring(left, open == "broomhilda" ? 1 : open == "debakey" ? 0.12 : 0, dt, 120, 14) * size * 0.78
			const r = spring(right, open == "debakey" ? 1 : open == "broomhilda" ? 0.12 : 0, dt, 120, 14) * size * 0.78
			const tall = size * 0.8, deep = tall * 0.5
			g.cube(m.t(0, deep / 2, 0).s(size, deep, size), main, -0.12)
			g.cube(m.t(0, deep + size * 0.08, 0).s(size * 0.74, size * 0.16, size * 0.74), INK, -0.3)
			g.cube(m.t(0, deep + size * 0.16 + tall * 0.2, 0).s(size, tall * 0.4, size), main)
			const top = deep + size * 0.16 + tall * 0.4
			g.cube(m.t(0, top + 0.02, 0).s(size * 0.84, 0.05, size * 0.84), ink, -0.1)
			g.cube(m.t(0, top + 0.05, 0).s(size * 0.68, 0.05, size * 0.68), GOLD)
			const lookAt = { x: open == "broomhilda" ? -0.8 : open == "debakey" ? 0.8 : 0, y: -0.4 }
			for (const side of [-1, 1]) drawEye(g, faced(m.t(0, top + 0.12, 0)).t(side * size * 0.17, 0, 0.1).rx(-0.8), size * 0.13, lookAt, time % 4.3 < 0.13 ? 0.15 : 1)

			// Left: Broomhilda. A brick, a vine, and a note you can't take.
			const a = m.t(0, deep / 2, size / 2 + l)
			if (l > 0.25) {
				g.cube(a.t(0, -deep * 0.34, -l / 2).s(size * 0.8, 0.12, l), CREAM, -0.05)
				for (const side of [-1, 1]) g.cube(a.t(side * size * 0.4, -deep * 0.1, -l / 2).s(0.1, deep * 0.5, l), CREAM, -0.05)
				const want = held && dragging && focus ? clamp((-drag.x * 0.5 - drag.y * 0.7) / 1.6, 0, 1) : 0
				tug = dragging && held ? ease(tug, want, 14, dt) : ease(tug, 0, 2.4, dt)
				const note = a.t(size * 0.12, 0.05 + tug * 0.9, -l * 0.42 + tug * 1.7)
				g.cube(a.t(-size * 0.22, 0, -l * 0.62).s(size * 0.24, deep * 0.42, l * 0.34), "#ff6a00")
				g.cube(note.rx(0.18 + tug * 0.3).s(size * 0.34, 0.06, size * 0.42), "#ffffff", 0.2)
				for (const row of [-1, 0, 1]) g.cube(note.rx(0.18 + tug * 0.3).t(0, 0.05, row * size * 0.1).s(size * 0.24, 0.03, 0.06), "#2f8f6b", -0.1)
				const hold = { x: size * 0.12, y: 0.2 + tug * 0.9, z: -l * 0.42 + tug * 1.7 - size * 0.12 }
				drawTube(g, a, { x: -size * 0.3, y: 0.1, z: -l * 0.8 }, { x: -size * 0.1, y: 1.2 - tug * 0.7, z: -l * 0.7 }, hold, 0.13, 0.1, "#2f8f6b", { count: 13, line: 0.05 })
				for (let i = 0; i < 5; i++) {
					const t = 0.15 + i * 0.17, sway = still ? 0 : Math.sin(time * 2 + i) * 0.05
					g.ball(a.t(mix(-size * 0.3, hold.x, t), 0.35 + Math.sin(t * Math.PI) * (0.55 - tug * 0.3) + sway, mix(-l * 0.8, hold.z, t)).rz(i % 2 ? 0.7 : -0.7).s(0.24, 0.08, 0.16), "#4fb487", 0.1, 0.04)
				}
			}
			g.cube(a.s(size * 0.9, deep * 0.82, 0.18), CREAM)
			g.cube(a.t(0, 0, 0.08).s(size * 0.5, 0.12, 0.1), "#2f8f6b")
			g.ball(a.t(0, 0, 0.2).s(0.2), "#ff6a00", 0, 0.05)

			// Right: the book. A rabbit, and a tray with something about to go missing from it.
			const b = m.t(size / 2 + r, deep / 2, 0)
			if (r > 0.25) {
				g.cube(b.t(-r / 2, -deep * 0.34, 0).s(r, 0.12, size * 0.8), GOLD)
				for (const side of [-1, 1]) g.cube(b.t(-r / 2, -deep * 0.1, side * size * 0.4).s(r, deep * 0.5, 0.1), GOLD)
				const rise = clamp(r / (size * 0.6)), wide = theft >= 0 || snatched
				const rabbit = faced(b.t(-r * 0.66, mix(-0.4, 0.62, rise), -size * 0.2)).rx(-0.5).s(1.42)
				g.ball(rabbit.s(0.56, 0.5, 0.5), "#fffdf7", 0.1, 0.06)
				for (const side of [-1, 1]) {
					const flop = side * 0.16 + (still ? 0 : Math.sin(time * 1.7 + side) * 0.05)
					g.ball(rabbit.t(side * 0.27, 0.95, -0.1).rz(-flop).s(0.15, 0.62, 0.12), "#fffdf7", 0.05, 0.06)
					g.ball(rabbit.t(side * 0.27, 0.93, 0).rz(-flop).s(0.07, 0.44, 0.1), "#f4a9a0")
					drawEye(g, rabbit.t(side * 0.22, 0.04, 0.42), wide ? 0.2 : 0.14, { x: wide ? 0.2 : Math.sin(time * 1.3) * 0.8, y: wide ? 0.6 : -0.5 }, 1, wide ? 1.2 : 1)
				}
				g.ball(rabbit.t(0, 0.36, 0).s(0.54, 0.26, 0.5), "#3b7fc4", 0.05, 0.06)
				g.ball(rabbit.t(0, -0.1, 0.5).s(0.08), "#f4a9a0")
				const tray = b.t(-r * 0.42, -0.04, size * 0.14)
				g.cube(tray.s(r * 0.66, 0.08, size * 0.48), "#132c47", 0.1)
				if (theft >= 0) {
					theft += dt * (still ? 4 : 1)
					if (theft > 2.1) { theft = -1; snatched = true }
				}
				// The hand comes out of the back of the drawer, takes them, and goes.
				const reach = theft < 0 ? 0 : theft < 0.8 ? smooth(theft / 0.8) : theft < 1.1 ? 1 : 1 - smooth(clamp((theft - 1.1) / 0.9))
				const home = { x: -r * 0.85, y: -0.1, z: size * 0.13 }, grab = { x: -r * 0.42, y: 0.2, z: size * 0.16 }
				const tip = { x: mix(home.x, grab.x, reach), y: mix(home.y, grab.y, reach) + Math.sin(reach * Math.PI) * 0.7, z: grab.z }
				const taken = theft > 0.95
				if (!snatched) drawForceps(g, taken ? b.t(tip.x, tip.y + 0.12, tip.z).ry(-1.2) : tray.t(0, 0.14, size * 0.06).ry(-Math.PI / 2).s(1.05), 0.2)
				if (reach > 0.02) {
					drawTube(g, b, home, { x: (home.x + tip.x) / 2, y: tip.y + 0.6, z: tip.z }, tip, 0.3, 0.22, ORANGE, { count: 9 })
					g.ball(b.t(tip.x, tip.y, tip.z).s(0.32), ORANGE, 0, 0.07)
					for (const f of [-1, 0, 1]) g.ball(b.t(tip.x + 0.2, tip.y - 0.05, tip.z + f * 0.22).s(0.15), GOLD, 0, 0.07)
				}
			}
			g.cube(b.s(0.18, deep * 0.82, size * 0.9), GOLD)
			g.cube(b.t(0.08, 0, 0).s(0.1, deep * 0.44, size * 0.5), "#132c47")
			g.ball(b.t(0.2, 0, 0).s(0.2), CREAM, 0, 0.05)
			const p = m.at()
			if (open == "broomhilda") return dragging || tug > 0.05
				? { x: p.x + size * 0.12 + 0.3, y: deep / 2 + 0.3 + tug * 0.9, z: p.z + size / 2 + l * 0.58 + tug * 1.7 + size * 0.24 }
				: { x: p.x + size * 0.5, y: 0.7, z: p.z + size / 2 + l + 0.7 }
			if (open == "debakey") return { x: p.x + size / 2 + r + 0.7, y: 0.7, z: p.z + size * 0.55 }
		},
	}
}

/** TCAR: clamp the artery below the fork and the blood runs backwards, through a filter. */
function artery({ say, buzz }: Host, { colors }: Project): Toy {
	let clamped = false, flow = 1, distance = 0, back = 0, caught = 0, downAt = 0
	const RED = "#e5484d", CRUMB = "#ffe9b0"
	// Laid out facing the viewer, in units of the box, with y up.
	const line = (points: [number, number][]) => (t: number): [number, number] => {
		const k = clamp(t) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(k)), f = k - i
		const at = (n: number) => points[clamp(n, 0, points.length - 1)]
		const curve = (axis: 0 | 1) => {
			const [p, q, r, s] = [at(i - 1)[axis], at(i)[axis], at(i + 1)[axis], at(i + 2)[axis]]
			return q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p)))
		}
		return [curve(0), curve(1)]
	}
	const trunk = line([[-0.1, 0], [-0.1, 0.35], [-0.08, 0.72]])
	const internal = line([[-0.08, 0.72], [-0.3, 0.98], [-0.34, 1.3], [-0.22, 1.75]])
	const external = line([[-0.08, 0.72], [0.12, 0.96], [0.2, 1.2], [0.24, 1.5]])
	const shunt = line([[-0.09, 0.5], [0.25, 0.42], [0.5, 0.55], [0.58, 0.8]])
	const set = (on: boolean) => { if (clamped == on) return; clamped = on; buzz(); say(on ? "Clamped. Now it runs backwards." : "And forwards again.") }
	return {
		verb: () => clamped ? "Let go" : "Pinch the artery",
		act: () => set(!clamped),
		press: () => { downAt = performance.now(); if (clamped) { downAt = 0; set(false) } else set(true) },
		// A tap leaves the clamp on; a long squeeze lets go when you do.
		release: () => { if (downAt && performance.now() - downAt > 450) set(false) },
		reset: () => { clamped = false; caught = 0; back = 0 },
		draw({ g, m, size, dt, open, focus }) {
			flow = ease(flow, clamped ? -1 : 1, 3, dt)
			if (focus) distance += flow * dt * 0.32
			if (flow < 0) { back += -flow * dt * 0.32; caught = Math.min(14, caught + dt * 1.3) }
			const lid = lidAway(m, size, open)
			const base = drawBox(g, m, size, [colors[0], "#2a2e38", RED], { open, lid })
			if (open < 0.15) return
			const board = faced(m.t(0, base * 0.8, 0)).rx(-0.28), grow = smooth(clamp((open - 0.15) / 0.85))
			const at = ([x, y]: [number, number]) => board.t(x * size * 1.05, y * size * grow, 0)
			const glass = (path: (t: number) => [number, number], count: number, width: number) => {
				// The vessel is a pair of pale walls, so what's inside is always in view.
				for (let i = 0; i <= count; i++) {
					const [x, y] = path(i / count), [ax, ay] = path((i - 0.5) / count), [bx, by] = path((i + 0.5) / count)
					const l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l
					for (const side of [-1, 1]) g.ball(at([x + nx * side * width, y + ny * side * width]).t(0, 0, -0.1).s(0.085 * size / 2.5), colors[1], 0.1)
				}
			}
			glass(trunk, 14, 0.13); glass(internal, 18, 0.1); glass(external, 14, 0.08)
			const phase = (n: number, shift: number) => ((n + shift) % 1 + 1) % 1
			const beads = (path: (t: number) => [number, number], count: number, shift: number, radius: number, spread: number, crumbs = 0) => {
				for (let i = 0; i < count; i++) {
					const t = phase(i / count, shift), [x, y] = path(t), crumb = crumbs && i % crumbs == 0
					g.ball(at([x + Math.sin(i * 2.4) * spread, y + Math.cos(i * 1.7) * spread * 0.4]).t(0, 0, 0.05).s(radius * (crumb ? 1.25 : 1) * size / 2.5), crumb ? CRUMB : RED, crumb ? 0.1 : 0, 0.03)
				}
			}
			// Below the clamp it waits. Above it, the two branches empty back down and out of the side.
			beads(trunk, 16, Math.max(distance, 0) * 0.9 * (clamped ? 0 : 1), 0.12, 0.05, 8)
			beads(internal, 18, distance * 0.8, 0.11, 0.035, 6)
			beads(external, 12, distance * 0.8, 0.09, 0.025)
			if (flow < 0.6) {
				glass(shunt, 14, 0.065)
				if (flow < 0) beads(shunt, 11, back, 0.09, 0.015, 4)
			}
			const [fx, fy] = shunt(1), filter = at([fx, fy + 0.08]), shown = clamp((0.7 - flow) / 0.7)
			if (shown > 0.05) {
				g.cube(filter.s(size * 0.3 * shown, size * 0.36 * shown, 0.35), STEEL, 0.05)
				g.cube(filter.t(0, 0, 0.18).s(size * 0.22 * shown, size * 0.27 * shown, 0.05), INK, -0.2)
				for (let i = 0; i < Math.floor(caught); i++) g.ball(filter.t((i % 4 - 1.5) * size * 0.05, (Math.floor(i / 4) - 1.4) * size * 0.055, 0.24).s(0.09), CRUMB, 0.1, 0.02)
			}
			const [px, py] = trunk(0.42), p = at([px, py]).t(0.25, 0, 0.5).at()
			return clamped ? p : { x: p.x + 0.5, y: p.y - 0.2, z: p.z + 0.2 }
		},
	}
}

/** Notes: real ones, with their real links, on springs. */
function beads({ say, buzz }: Host, { colors }: Project, { notes, links }: ToyData): Toy {
	const nodes = notes.map((_, i) => {
		const a = i * 2.4, r = 0.6 + Math.sqrt(i) * 0.6
		return { x: Math.cos(a) * r, y: 2.6 + Math.sin(a) * r * 0.8, vx: 0, vy: 0, degree: links.filter(link => link.includes(i)).length }
	})
	let held = -1, last = -1, turn = 0
	const pick = (i: number) => { held = last = i; buzz(); say(notes[i].title, `/zk/${notes[i].id}.html`) }
	return {
		verb: () => "Pull a note",
		act: () => {
			turn = (turn + 5) % nodes.length
			pick(turn)
			nodes[turn].vx += 9; nodes[turn].vy += 7
			held = -1
		},
		press: at => {
			const distances = nodes.map(node => near(at, node))
			pick(distances.indexOf(Math.min(...distances)))
		},
		release: () => { held = -1 },
		draw({ g, m, size, dt, open, pointer, focus, time, still }) {
			drawBox(g, m, size, colors, { open, lid: lidAway(m, size, open) })
			if (open < 0.1) return
			const steps = 2, h = dt / steps
			for (let s = 0; s < steps && focus; s++) {
				for (const [a, b] of links) {
					const p = nodes[a], q = nodes[b], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - 1.3) * 30 * h / d
					p.vx += dx * f; p.vy += dy * f; q.vx -= dx * f; q.vy -= dy * f
				}
				nodes.forEach((p, i) => {
					for (let j = 0; j < i; j++) {
						const q = nodes[j], dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 0.1
						if (d < 2.1) { const f = (2.1 - d) * 8 * h / d; p.vx += dx * f; p.vy += dy * f; q.vx -= dx * f; q.vy -= dy * f }
					}
					p.vx += -p.x * 2.6 * h; p.vy += (size * 1.3 - p.y) * 2.6 * h
					if (i == held) { p.vx += (pointer.x - p.x) * 190 * h; p.vy += (pointer.y - p.y) * 190 * h; p.vx *= 0.8; p.vy *= 0.8 }
					const drag = Math.exp(-4.2 * h)
					p.vx *= drag; p.vy *= drag
					p.x += p.vx * h; p.y += p.vy * h
				})
			}
			const front = faced(m.t(0, 0, 0)).rx(-40 * Math.PI / 180), k = smooth(clamp(open))
			const at = (i: number) => ({ x: nodes[i].x * k, y: mix(0.8, nodes[i].y, k) + (still ? 0 : Math.sin(time * 1.4 + i) * 0.03), z: 1.4 })
			for (const [a, b] of links) drawRod(g, front, at(a), at(b), 0.09, a == last || b == last ? GOLD : colors[2], a == last || b == last ? 0.2 : 0)
			nodes.forEach((node, i) => {
				const p = at(i)
				g.ball(front.t(p.x, p.y, p.z + 0.1).s(0.24 + Math.min(node.degree, 6) * 0.045), i == last ? GOLD : i % 3 ? colors[1] : "#5eead4", 0.1, 0.06)
			})
			if (held >= 0) { const p = at(held); return front.t(p.x, p.y, p.z + 0.4).at() }
		},
	}
}

/** Essays: a sheet of paper that unrolls. The titles on it are in the card, as real links. */
function sheet({ buzz }: Host, { colors }: Project): Toy {
	let rolled = false
	const length = { at: 0, speed: 0 }
	return {
		verb: () => rolled ? "Unroll it" : "Roll it up",
		act: () => { rolled = !rolled; buzz() },
		press: () => { rolled = !rolled; buzz() },
		reset: () => { rolled = false },
		draw({ g, m, size, dt, open, time, still }) {
			const base = drawBox(g, m, size, colors, { open, lid: lidAway(m, size, open) })
			const k = Math.max(0, spring(length, open > 0.5 && !rolled ? 1 : 0, dt, 60, 11))
			if (open < 0.1) return
			const long = size * 1.75 * k, start = size * 0.3
			// Up out of the box, over the edge, and down onto the floor.
			const path = (d: number): [number, number] => {
				const over = size * 0.42
				if (d < over) return [d - start, base + 0.55 + Math.sin(d / over * Math.PI) * 0.12]
				const fall = d - over, drop = base + 0.35
				return fall < drop ? [over - start + 0.42 + fall * 0.3, base + 0.55 - fall] : [over - start + 0.42 + drop * 0.3 + fall - drop, 0.2 + (still ? 0 : Math.sin(time * 2 + fall * 2) * 0.03)]
			}
			const pieces = 22
			for (let i = 0; i < pieces; i++) {
				const a = path(long * i / pieces), b = path(long * (i + 1) / pieces)
				const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) + 0.04
				const strip = m.t(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2).rx(-Math.atan2(dy, dz))
				g.cube(strip.s(size * 0.66, 0.06, l), "#fffdf7", 0.1)
				if (i % 2 && i > 1) g.cube(strip.t(i % 8 == 3 ? -size * 0.08 : 0, 0.05, 0).s(size * (i % 8 == 3 ? 0.36 : 0.5), 0.03, l * 0.45), i % 8 == 3 ? colors[2] : INK, i % 8 == 3 ? 0 : 0.1)
			}
			const [z, y] = path(long)
			for (let i = 0; i < 9; i++) g.ball(m.t((i / 8 - 0.5) * size * 0.66, y + 0.16, z + 0.1).s(0.26 - k * 0.08), "#fffdf7", -0.05, 0.05)
		},
	}
}

/** C.V.: one slip for every publication. Run a hand down the pile. */
function papers({ buzz, say }: Host, { colors }: Project, { papers }: ToyData): Toy {
	let riffle = 1, spot = 0.7
	return {
		verb: () => "Riffle the papers",
		act: () => { riffle = 0; buzz(); say(`${papers} of them.`) },
		press: () => { riffle = 0; buzz() },
		draw({ g, m, size, dt, open, pointer, held }) {
			const base = drawBox(g, m, size, colors, { open, lid: lidAway(m, size, open) })
			if (open < 0.1) return
			riffle = Math.min(1.4, riffle + dt * 1.1)
			const thick = size * 1.15 / papers, k = smooth(clamp(open))
			spot = held ? ease(spot, clamp((pointer.y - base) / (size * 1.0)), 16, dt) : ease(spot, riffle < 1.2 ? 1.2 - riffle * 1.2 : -1, 14, dt)
			for (let i = 0; i < papers; i++) {
				const t = i / papers, out = Math.exp(-(((t - spot) * 7) ** 2))
				const y = base + 0.1 + i * thick * k, wobble = Math.sin(i * 12.9) * 0.05
				g.cube(m.t(wobble + out * size * 0.28, y, Math.cos(i * 7.7) * 0.05 + out * size * 0.28).ry(out * 0.35 + wobble).s(size * 0.56, thick * 0.92 * k + 0.01, size * 0.66), i % 9 == 4 ? GOLD : i % 9 == 7 ? "#5eead4" : "#ffffff", i % 2 ? 0.02 : 0.2)
			}
		},
	}
}

/** ICU length of stay: beds, days, and a line you can move. No numbers, because these ones aren't real. */
function beds({ buzz, say }: Host, { colors }: Project): Toy {
	const days = [3, 6, 2, 5, 4], line = { at: 0.9, speed: 0 }
	let level = 0.55
	return {
		verb: () => "Move the line",
		act: () => { level = level > 0.75 ? 0.25 : level + 0.2; buzz(); say("Blocks are for show. The dashboard has the real ones.") },
		press: () => buzz(),
		draw({ g, m, size, dt, open, pointer, held, focus }) {
			const base = drawBox(g, m, size, colors, { open, lid: lidAway(m, size, open) })
			if (open < 0.1) return
			if (held && focus) level = clamp((pointer.y - base) / (size * 1.25))
			const at = spring(line, level, dt, 200, 20), k = smooth(clamp(open)), unit = size * 0.2, high = at * unit * 6.4
			days.forEach((count, i) => {
				const x = (i - 2) * size * 0.165
				const bed = m.t(x, base, 0)
				g.cube(bed.t(0, 0.12, 0).s(size * 0.13, 0.12, size * 0.6), "#ffffff", 0.1)
				g.cube(bed.t(0, 0.24, -size * 0.22).s(size * 0.1, 0.12, size * 0.12), colors[1])
				for (let d = 0; d < count; d++) {
					const y = (0.24 + d * unit) * k
					g.cube(bed.t(0, y + unit / 2, size * 0.08).s(size * 0.12, unit * 0.88 * k, size * 0.3), y + unit * 0.5 > high ? colors[2] : "#9fb0f0", 0.05)
				}
			})
			const bar = m.t(0, base + 0.2 + high, size * 0.32)
			g.cube(bar.s(size * 1.05, 0.1, 0.1), INK)
			for (const side of [-1, 1]) g.ball(bar.t(side * size * 0.54, 0, 0).s(0.2), GOLD, 0, 0.06)
			return held ? bar.t(size * 0.54, 0, 0.2).at() : undefined
		},
	}
}

function plain(_: Host, { colors }: Project): Toy {
	return { verb: () => "", act() {}, draw({ g, m, size, open }) { drawBox(g, m, size, colors, { open, lid: lidAway(m, size, open) }) } }
}

const TOYS = { heavy, drawers, chest, artery, beads, sheet, papers, beds }
export const makeToy = (project: Project, host: Host, data: ToyData): Toy => (project.toy ? TOYS[project.toy] : plain)(host, project, data)
