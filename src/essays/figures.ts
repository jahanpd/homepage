/**
 * Every essay is also a small town, built from its own text. A paragraph is a neighbourhood, a
 * sentence is a building as tall as it is long, with a floor for each clause. Questions have a
 * lamp on the roof, quotations a pair of flags, and very short sentences are trees. The creature
 * from the box walks through as you read, and the town takes on its colours behind it.
 *
 * The plan and colours are picked by the essay's address, so they never change once it's out.
 */
import { createRenderer, flatten, M, type Renderer } from "../world/gl"
import { drawHead, limb } from "../world/creature"
import { clamp, ease, faced, mix, smooth, CREAM, GOLD, INK, ORANGE } from "../world/draw"
import type { Sentence } from "../lib/essays"

type Spot = { x: number, z: number, words: number, clauses: number, kind: number, part: number, tall: number }
type Town = { spots: Spot[], grounds: { x: number, z: number, radius: number }[], colors: string[], ground: string, left: number, right: number, top: number, bottom: number }

const TEAL = "#17b0a4", PINK = "#e08a97", WINE = "#8a1c34", GREEN = "#3c9a55", SLATE = "#5d6a94", UNREAD = "#dfe3ee"
const PALETTES = [
	{ colors: [ORANGE, GOLD, INK, TEAL], ground: "#ffe0a0" },
	{ colors: [TEAL, INK, GOLD, PINK], ground: "#a9e6dc" },
	{ colors: [WINE, PINK, GOLD, INK], ground: "#f6cdd0" },
	{ colors: [GREEN, GOLD, TEAL, WINE], ground: "#bfe3b4" },
	{ colors: [SLATE, ORANGE, TEAL, GOLD], ground: "#c9d3ec" },
]
const MOST = 420, TREE = 5

/** Cells of a square spiral, from the middle out. Each is next to the one before. */
function* spiral() {
	let x = 0, z = 0, dx = 1, dz = 0
	for (let run = 1; ; run++) for (let turn = 0; turn < 2; turn++) {
		for (let i = 0; i < run; i++) { yield { x, z }; x += dx; z += dz }
		[dx, dz] = [-dz, dx]
	}
}

const PLANS: ((parts: Sentence[][]) => { x: number, z: number }[][])[] = [
	// Streets: a row for each paragraph, walked up one and down the next.
	parts => {
		const wide = Math.max(5, Math.ceil(Math.sqrt(parts.flat().length) * 1.25))
		let z = 0, back = false
		return parts.map(part => {
			const cells = part.map((_, i) => {
				if (i && i % wide == 0) { z++; back = !back }
				return { x: back ? wide - 1 - i % wide : i % wide, z }
			})
			z += 1.5; back = !back
			return cells
		})
	},
	// A spiral: one long road, with a gap between paragraphs.
	parts => {
		const road = spiral()
		return parts.map((part, i) => { if (i) road.next(); return part.map(() => road.next().value!) })
	},
	// Islands: a cluster for each paragraph.
	parts => {
		const size = Math.sqrt(Math.max(...parts.map(part => part.length))) + 1.1
		return parts.map((part, i) => {
			const road = spiral(), a = i * 2.39996, far = size * 0.92 * Math.sqrt(i)
			return part.map(() => { const cell = road.next().value!; return { x: cell.x + Math.cos(a) * far, z: cell.z + Math.sin(a) * far } })
		})
	},
]

function plan(slug: string, shape: Sentence[][]): Town {
	let seed = 2166136261
	for (const letter of slug) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619) >>> 0
	seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0
	// A very long essay gets a building for every few sentences.
	const each = Math.ceil(shape.flat().length / MOST)
	let parts = shape.filter(part => part.length)
	let n = 0
	if (each > 1) parts = parts.map(part => part.filter(() => n++ % each == 0)).filter(part => part.length)
	if (!parts.length) parts = [[[3, 1, 0], [12, 2, 0], [4, 1, 0]]]
	const { colors, ground } = PALETTES[seed % PALETTES.length], pick = (seed >>> 8) % PLANS.length
	// Lots of short paragraphs would make one long thin row of streets, so those get the spiral.
	const cells = PLANS[pick == 0 && parts.length > 2.2 * Math.max(5, Math.sqrt(parts.flat().length) * 1.25) ? 1 : pick](parts)
	const longest = Math.max(18, ...parts.flat().map(([words]) => Math.min(words, 60)))
	const spots = parts.flatMap((part, i) => part.map(([words, clauses, kind], j): Spot => ({ ...cells[i][j], words, clauses, kind, part: i, tall: words <= TREE ? 0.9 : 0.35 + Math.min(words, 60) / longest * 3.4 })))
	const grounds = cells.map((part): Town["grounds"][number] => {
		const x = part.reduce((sum, cell) => sum + cell.x, 0) / part.length, z = part.reduce((sum, cell) => sum + cell.z, 0) / part.length
		return { x, z, radius: Math.max(...part.map(cell => Math.hypot(cell.x - x, cell.z - z))) + 1.5 }
	})
	const feet = spots.map(({ x, z }) => flatten(x, 0, z)), roofs = spots.map(({ x, z, tall }) => flatten(x, tall, z))
	return { spots, grounds, colors, ground, left: Math.min(...feet.map(at => at.x)) - 1, right: Math.max(...feet.map(at => at.x)) + 1, top: Math.min(...roofs.map(at => at.y)) - 1.4, bottom: Math.max(...feet.map(at => at.y)) + 0.9 }
}

function draw(g: Renderer, { spots, grounds, colors, ground, left, right, top, bottom }: Town, at: number, time: number, width: number, height: number) {
	const last = spots.length - 1, here = at * last
	const scale = Math.min(width * 0.9 / (right - left), height * 0.9 / (bottom - top), 46)
	for (const { x, z, radius } of grounds) g.pool(x, z, radius, 1.4, ground, { alpha: 0.9, light: 0.7 })

	// Unread buildings are pale and half built.
	const built = (i: number) => smooth(clamp((here - i) * 0.8 + 1))
	const roof = (i: number) => spots[i].tall * mix(0.45, 1, built(i))
	spots.forEach(({ x, z, words, clauses, kind, part }, i) => {
		const up = built(i), read = up > 0.5, tall = roof(i), m = new M().t(x, 0, z)
		const hex = read ? colors[part % colors.length] : UNREAD
		if (words <= TREE) {
			g.cube(m.t(0, tall * 0.25, 0).s(0.14, tall * 0.5, 0.14), read ? "#5b3a28" : UNREAD)
			g.ball(m.t(0, tall * 0.68, 0).s(0.36, tall * 0.42, 0.36), read ? GREEN : UNREAD, 0, read ? 0.04 : 0)
			return
		}
		g.cube(m.t(0, tall / 2, 0).s(0.8, tall, 0.8), hex)
		const floors = Math.min(clauses, 6)
		for (let k = 1; k < floors; k++) g.cube(m.t(0, tall * k / floors, 0).s(0.84, 0.06, 0.84), read ? CREAM : "#eef0f6")
		if (!read) return
		if (kind == 1) g.ball(m.t(0, tall + 0.24, 0).s(0.22 + Math.sin(time * 3 + i) * 0.015), GOLD, 0.2, 0.04)
		if (kind == 2) for (const side of [-0.22, 0.22]) {
			g.cube(m.t(side, tall + 0.25, -side).s(0.05, 0.5, 0.05), INK)
			g.cube(m.t(side + 0.13, tall + 0.4, -side).s(0.24, 0.18, 0.05), "#d8433f")
		}
	})

	// The creature hops from roof to roof.
	const i = Math.min(last, Math.floor(here)), next = Math.min(last, i + 1), t = here - i, from = spots[i], to = spots[next]
	const lamp = (n: number) => spots[n].kind && spots[n].words > TREE ? 0.42 : 0
	const hop = Math.sin(t * Math.PI), size = Math.max(0.8, 24 / scale), breath = 1 + Math.sin(time * 2.4) * 0.03
	const y = mix(roof(i) + lamp(i), roof(next) + lamp(next), smooth(t)) + hop * 0.5
	const body = faced(new M().t(mix(from.x, to.x, t), y, mix(from.z, to.z, t))).s(size)
	const way = flatten(to.x - from.x, 0, to.z - from.z)
	drawHead(g, body.t(0, 0.42, 0).s(0.4, 0.4 * breath, 0.4), { clock: time, look: { x: clamp(way.x, -1, 1) * 0.7, y: -0.4 }, open: Math.sin(time * 0.9) > 0.985 ? 0.1 : 0.9, wide: 1, neck: false, eyes: 1.15 })
	// Two hands on the edge of the roof.
	for (const side of [-1, 1]) limb(g, body, [[side * 0.3, 0.3, 0.1], [side * 0.62, 0.42 + hop * 0.3, 0.2], [side * 0.6, 0.2 + hop * 0.5, 0.42], [side * 0.5, 0.02 + hop * 0.6, 0.46]], 0.1, 0.065, { count: 12 })
	g.draw({ x: (left + right) / 2, y: (top + bottom) / 2, scale, atX: width / 2, atY: height / 2 }, true)
}

/**
 * Browsers only allow a page about sixteen WebGL canvases, and there may be more essays than
 * that. One hidden canvas does all the drawing, and each figure keeps a copy of its picture.
 */
let shared: { canvas: HTMLCanvasElement, g: Renderer } | null | undefined
function studio() {
	if (shared === undefined) {
		const canvas = document.createElement("canvas"), g = createRenderer(canvas)
		shared = g ? { canvas, g } : null
	}
	return shared
}

/** `progress` says how far through to be, from 0 to 1, when nobody is pointing at it. */
export function startFigure(holder: HTMLElement, progress: () => number) {
	const made = studio()
	if (!made) { holder.hidden = true; return }
	const { canvas: source, g } = made, canvas = holder.querySelector("canvas")!, paper = canvas.getContext("2d")!
	const town = plan(holder.dataset.slug!, JSON.parse(holder.dataset.shape!))
	const still = matchMedia("(prefers-reduced-motion: reduce)").matches
	let at = clamp(progress()), time = 0, last = 0, frame = 0, pointed: number | null = null, seen = false, lively = 4

	const tick = (now: number) => {
		frame = 0
		if (!seen || document.hidden) return
		// A frame can be stamped slightly before the scroll that asked for it.
		const dt = clamp((now - last) / 1000, 0, 0.06), to = clamp(pointed ?? progress())
		last = now
		at = still ? to : ease(at, to, 5, dt)
		// Movement of its own only lasts a few seconds after you do something.
		lively = Math.abs(to - at) > 0.002 || pointed !== null ? 4 : Math.max(0, lively - dt)
		if (!still) time += dt * Math.min(1, lively)
		const width = holder.clientWidth, height = holder.clientHeight
		if (!width || !height) return
		g.resize(width, height)
		draw(g, town, at, time, width, height)
		if (canvas.width != source.width || canvas.height != source.height) { canvas.width = source.width; canvas.height = source.height }
		canvas.style.width = source.style.width; canvas.style.height = source.style.height
		paper.clearRect(0, 0, canvas.width, canvas.height)
		paper.drawImage(source, 0, 0)
		if (lively > 0 && !(still && at == to)) frame = requestAnimationFrame(tick)
	}
	const stir = () => { lively = 4; if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) } }
	new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; if (seen) stir() }, { rootMargin: "80px" }).observe(holder)
	new ResizeObserver(stir).observe(holder)
	addEventListener("scroll", stir, { passive: true })
	document.addEventListener("visibilitychange", stir)
	source.addEventListener("webglcontextrestored", stir)
	holder.addEventListener("pointermove", event => {
		if (event.pointerType != "mouse") return
		const box = holder.getBoundingClientRect()
		pointed = (event.clientX - box.left) / box.width
		stir()
	})
	holder.addEventListener("pointerleave", () => { pointed = null; stir() })
}
