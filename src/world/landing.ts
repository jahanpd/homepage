/**
 * The homepage before you open the box: the original icon, with something living in it.
 *
 * It should be easy to miss. The creature is sculpted out of small lit spheres and dithered in
 * the icon's own colours, so it sits in the same light and grain as the box, and mostly stays in
 * the dark. It is drawn on a 2D canvas, so nothing heavy loads until the click.
 */
import { FLESH, type Flesh } from "./flesh"

type P = [number, number]
type P3 = [x: number, y: number, z: number]

/** Where the 200px icon sits on the canvas, leaving room for fingers. */
export const STAGE = { width: 340, height: 330, x: 70, y: 70, icon: 200 }

/** The icon's two halves, and the outline of the lid with a little more, so no fringe is left when it lifts. */
const LOWER: P[] = [[33, 109], [48, 99], [100, 133], [150, 99], [166, 109], [166, 136], [100, 179], [33, 136]]
const UPPER: P[] = [[100, 16], [168, 59], [168, 89], [100, 134], [31, 89], [31, 59]]
const LID_CUT: P[] = [[100, 14], [170, 57], [170, 95], [150, 106], [100, 136], [48, 106], [29, 95], [29, 57]]
/** The dark between them. */
const HOLLOW: P[] = [[46, 98], [100, 134], [152, 98], [150, 76], [100, 56], [48, 76]]
const HOLE: P[] = [[60, 106], [100, 140], [139, 106], [150, 76], [100, 56], [48, 76]]
/** The dark patches on the lid that were always going to be eyes: two either side. */
const PATCH = (x: number, y: number): P[] => [[x - 9, y], [x, y - 5.8], [x + 9, y], [x, y + 5.8]]
const SLOTS: { eye: P, patches: P[][] }[] = [
	{ eye: [75, 69], patches: [PATCH(67, 64), PATCH(83.5, 74.3)] },
	{ eye: [125, 69], patches: [PATCH(133, 64), PATCH(116.5, 74.3)] },
]

const TONES = Object.fromEntries(Object.entries(FLESH).map(([name, steps]) => [name, steps.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)))])) as Record<Flesh, number[][]>
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(n => (n + 0.5) / 16)
const threshold = (x: number, y: number) => BAYER[(x & 3) + (y & 3) * 4]
/** The same uneven print as the icon's faces. */
const grain = (x: number, y: number) => { const n = Math.sin(Math.round(x) * 12.99 + Math.round(y) * 78.23) * 43758.5; return n - Math.floor(n) - 0.5 }

const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const between = (t: number, from: number, to: number) => t > from && t < to ? 1 : 0
const smooth = (t: number) => t * t * (3 - 2 * t)
/** How far `t` is through a stretch of time, eased, 0 to 1. */
const during = (t: number, from: number, to: number) => smooth(clamp((t - from) / (to - from)))

/** The box in the icon is five units wide, seen from the same place as the 3D one. */
const UNIT = 19.04, C45 = Math.SQRT1_2, SIN = Math.sin(40 * Math.PI / 180), COS = Math.cos(40 * Math.PI / 180)
const project = ([x, y, z]: P3) => ({ x: 100 + (x - z) * C45 * UNIT, y: 137.6 + ((x + z) * C45 * SIN - y * COS) * UNIT, depth: ((x + z) * 0.5417 + y * 0.6428) * UNIT })
/** One lump of creature: where, how big, which colours, and how deep in shadow. */
type Bead = { x: number, y: number, depth: number, r: number, ramp: Flesh, dark: number, at?: P3 }

/** Every number the creature's pose is made of. Acts set targets; springs do the acting. */
const REST = { lid: 0, slots: 0, open: 0, wide: 0, gazeX: 0, gazeY: 0, shut: 0, squash: 0, fingers: 0, drum: 0, beckon: 0, forceps: 0, snap: 0, tap: 0, hit: 0 }
type Pose = typeof REST
type Act = { at: number, length: number, pose: (t: number) => Partial<Pose> }

/**
 * First, an accident. A pair of DeBakeys slides out of the box, teeters, and lands on the page.
 * A pause. Eyes: at the forceps, then at you. Then fingertips curl over the edge, one by one,
 * and wait. The hand follows them out, freezes halfway, and takes them back. Come near and it bolts, and waits for you to look away.
 */
const DROP_AT = 1.1, LANDED = 2.1
/** Seconds into the theft: when the fingers come out, when the hand follows, when it has hold of them, when it runs. */
const FEEL = 2.3, CREEP = 3.75, GRAB = 7.25, RUN = 8
/** How far along its way the hand is when only the fingers show. */
const PERCH = 0.165
/** Half the length of the forceps, and which way they end up pointing. */
const HALF = 1.75, LYING = -0.55
/** Where the hand goes: out of the gap, over the edge, down the side and along the page. And what's under its fingers on the way. */
const HAND_PATH: P3[] = [[-1.4, 2.25, -0.5], [1.5, 2.35, -0.5], [2.75, 2.75, -0.4], [3.3, 1.75, -0.1], [3.65, 0.85, 0.45], [4.55, 0.78, 1.2]]
const TOUCH_PATH: P3[] = [[-0.8, 2.1, -0.5], [2.1, 2.1, -0.5], [2.62, 1.75, -0.35], [2.72, 0.7, 0.0], [4.0, 0.06, 0.7], [5.1, 0.06, 1.3]]
const along = (path: P3[], t: number): P3 => {
	const s = clamp(t) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(s)), u = s - i
	const [a, b, c, d] = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(path.length - 1, i + 2)]]
	return [0, 1, 2].map(k => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k])))) as P3
}
/** Where the forceps are `t` seconds after they start to slip, and how they're turned. */
const falling = (t: number) => {
	const out = during(t, 0, 0.62), air = Math.max(0, t - 0.92), teeter = t < 0.92 ? Math.sin(clamp((t - 0.5) / 0.42) * Math.PI * 2) * 0.09 : 0
	const pitch = teeter + 1.05 * during(air, 0, 0.3) * (1 - during(air, 0.36, 0.52))
	const hop = (from: number, length: number, high: number) => { const u = clamp((air - from) / length); return high * 4 * u * (1 - u) }
	const y = Math.max(2.42 - 13 * air * air, HALF * Math.sin(Math.max(0, pitch)) + 0.07) + hop(0.52, 0.28, 0.5) + hop(0.8, 0.16, 0.12)
	return { at: [mix(-0.4, 2.6, out) + 2.3 * during(air, 0, 0.95), y, -0.3 + 1.6 * during(air, 0, 0.9)] as P3, pitch, yaw: LYING * during(air, 0.3, 0.98) }
}

// After that, small things, far apart, each a little less deniable than the last. `t` runs 0 to 1 through each act.
const ACTS: Act[] = [
	// A glint behind the lid, that looks one way, then at you.
	{ at: 2, length: 2.4, pose: t => ({ slots: 1, gazeX: t < 0.5 ? -1 : 0.25, gazeY: 0.3 }) },
	// The lid breathes.
	{ at: 6.4, length: 1.6, pose: () => ({ lid: 3 }) },
	// Fingertips feel for the edge, and think better of it.
	{ at: 9.4, length: 3.6, pose: t => ({ lid: 3, fingers: t < 0.75 ? 1 : 0, drum: between(t, 0.42, 0.62) }) },
	// Eyes, a long way back.
	{ at: 15, length: 3.8, pose: t => ({ lid: 9, open: t < 0.15 ? 0 : 0.74, gazeX: t < 0.42 ? -0.9 : t < 0.7 ? 0.9 : 0.1, gazeY: t < 0.7 ? 0 : 0.5 }) },
	// It has somebody's forceps. Click.
	{ at: 21, length: 4.2, pose: t => ({ lid: 4, forceps: t < 0.82 ? 1 : 0, snap: between(t, 0.4, 0.47) || between(t, 0.56, 0.63) }) },
	// One finger comes round the front and taps on the lid.
	{ at: 27.6, length: 4, pose: t => ({ lid: 3, tap: t < 0.8 ? 1 : 0, hit: between(t, 0.36, 0.42) || between(t, 0.5, 0.56), squash: between(t, 0.39, 0.42) || between(t, 0.53, 0.56) }) },
	// Then it stays: a hand on the edge, eyes behind it, and now and then one finger that says come here.
	{ at: 34, length: Infinity, pose: () => ({ lid: 9, open: 0.72, gazeX: 0.05, gazeY: 0.45, fingers: 1 }) },
]
/** After this long, everything holds still until you come near. */
const SETTLED = 56

export type Landing = {
	/** Play the press-and-shut that starts the opening, then hand over. */
	press: () => Promise<void>
	sleep: (asleep: boolean) => void
	/** Come back from the world: everything still, then one glint. */
	restart: () => void
	stop: () => void
}

export function startLanding(canvas: HTMLCanvasElement, image: HTMLImageElement): Landing {
	const ctx = canvas.getContext("2d")!
	const still = matchMedia("(prefers-reduced-motion: reduce)").matches
	const { width: W, height: H, x: LEFT, y: TOP } = STAGE

	// What the creature is drawn on before it goes behind, inside or in front of the box.
	const clay = document.createElement("canvas")
	clay.width = W; clay.height = H
	const clayCtx = clay.getContext("2d")!
	const pixels = clayCtx.createImageData(W, H), depths = new Float32Array(W * H)

	const pose: Pose = { ...REST }, speed: Pose = { ...REST }
	let clock = 0, last = performance.now(), frame = 0
	/** Seconds since the last act of the opening accident, and how that's going. */
	let scene = 0, fell = -1, sneak = 0, creep = 0, stolen = false
	let asleep = false, pressed = -1, blinkAt = 3, near = false, over = false
	const pointer = { x: 100, y: 400 }

	const path = (points: P[], dy = 0) => {
		ctx.beginPath()
		points.forEach(([x, y], i) => i ? ctx.lineTo(x, y + dy) : ctx.moveTo(x, y + dy))
		ctx.closePath()
	}
	const piece = (points: P[], dy: number) => {
		ctx.save()
		path(points, dy)
		ctx.clip()
		ctx.drawImage(image, 0, dy, 200, 200)
		ctx.restore()
	}

	const put = (at: number, [r, g, b]: number[]) => { const i = at * 4, d = pixels.data; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255 }
	const tone = (ramp: Flesh, level: number, x: number, y: number) => TONES[ramp][clamp(Math.floor(level * 4 + threshold(x, y)), 0, 4)]
	/** Paint into the clay with `make`, then lay it over the page, inside `clip` if there is one. */
	const layer = (make: () => void, clip?: P[][], dy = 0) => {
		pixels.data.fill(0)
		depths.fill(-1e9)
		make()
		clayCtx.putImageData(pixels, 0, 0)
		ctx.save()
		if (clip) {
			ctx.beginPath()
			for (const points of clip) { points.forEach(([x, y], i) => i ? ctx.lineTo(x, y + dy) : ctx.moveTo(x, y + dy)); ctx.closePath() }
			ctx.clip()
		}
		ctx.drawImage(clay, -LEFT, -TOP)
		ctx.restore()
	}
	const eachPixel = (cx: number, cy: number, r: number, visit: (at: number, x: number, y: number, dx: number, dy: number) => void) => {
		const ox = cx + LEFT, oy = cy + TOP
		for (let y = Math.max(0, Math.ceil(oy - r)); y <= Math.min(H - 1, oy + r); y++) for (let x = Math.max(0, Math.ceil(ox - r)); x <= Math.min(W - 1, ox + r); x++) {
			const dx = (x - ox) / r, dy = (y - oy) / r
			if (dx * dx + dy * dy <= 1) visit(y * W + x, x, y, dx, dy)
		}
	}
	/** Spheres that melt into each other, lit from the upper left like the icon. */
	const sculpt = (beads: Bead[]) => {
		for (const { x: bx, y: by, depth, r, ramp, dark } of beads) eachPixel(bx, by, r, (at, x, y, dx, dy) => {
			const nz = Math.sqrt(1 - dx * dx - dy * dy), z = depth + nz * r
			if (z <= depths[at]) return
			depths[at] = z
			const light = Math.max(0, -dx * 0.42 - dy * 0.62 + nz * 0.66)
			put(at, tone(ramp, 0.17 + light * 0.8 + grain(x - bx, y - by) * 0.13 - dark, x, y))
		})
	}
	/** The soft shadow a finger leaves on the box. */
	const shadow = (beads: Bead[]) => { for (const { x, y, r } of beads) eachPixel(x + 2, y + 2.5, r + 1, (at, px, py, dx, dy) => { if ((1 - dx * dx - dy * dy) * 0.9 > threshold(px, py)) put(at, TONES.pupil[0]) }) }
	/** An eye in the dark: mostly lid, a warm iris, one point of light. */
	const eyeball = (cx: number, cy: number, r: number, open: number, dark: number) => {
		if (open < 0.04) return
		const gx = pose.gazeX * 0.42, gy = pose.gazeY * 0.36, upper = mix(1, -0.62, open), lower = mix(1, 0.86, open), pupil = 0.24 + pose.wide * 0.1
		eachPixel(cx, cy, r, (at, x, y, dx, dy) => {
			const nz = Math.sqrt(1 - dx * dx - dy * dy), bow = dx * dx * 0.5
			const light = 0.2 + Math.max(0, -dx * 0.3 - dy * 0.35 + nz * 0.75) * 0.7 - dark
			// Skin above and below, in deeper shade than anything outside.
			if (dy < upper + bow || dy > lower - bow * 0.6) return put(at, tone("skin", light - 0.42 + grain(dx * r, dy * r) * 0.12, x, y))
			const out = Math.hypot(dx - gx, dy - gy), under = clamp(1 - (dy - upper - bow) * 2.4) * 0.3
			if (Math.hypot(dx - gx + 0.2, dy - gy + 0.22) < 1.15 / r) return put(at, TONES.white[4])
			put(at, out < pupil ? TONES.pupil[0] : out < 0.6 ? tone("iris", light - under + (0.6 - out) * -0.3 + (dy - gy) * 0.35 + 0.26, x, y) : tone("white", light - under - 0.04, x, y))
		})
	}

	/** Follow four points, thinning towards the end, with knuckles. `deep` is where the shade of the box ends. */
	const limb = (points: P3[], from: number, to: number, count: number, { deep, tip = 0.7, black = 0.7 }: { deep: (at: P3) => number, tip?: number, black?: number }): Bead[] => {
		const beads: Bead[] = []
		for (let i = 0; i <= count; i++) {
			const t = i / count, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
			const at = [0, 1, 2].map(axis => points.reduce((sum, point, j) => sum + point[axis] * w[j], 0)) as P3
			const dark = deep(at)
			if (dark > black) continue
			const knuckle = 0.028 * (Math.exp(-(((t - 0.42) * 11) ** 2)) + Math.exp(-(((t - 0.72) * 12) ** 2)))
			beads.push({ ...project(at), r: (mix(from, to, t ** 1.3) + knuckle) * UNIT, ramp: t > tip + (i % 3 - 1) * 0.02 ? "tip" : "skin", dark, at })
		}
		return beads
	}
	/** Fingers over the front-left edge. */
	const hand = () => [[-1.95, 0.72, 0.21], [-1.42, 1.0, 0.23], [-0.88, 1.06, 0.235], [-0.36, 0.86, 0.22]].map(([along, length, thick], i) => {
		// One after another, and never quite together.
		const k = clamp(pose.fingers * 1.45 - i * 0.15), tap = pose.drum * 0.3 * Math.max(0, Math.sin(clock * 9 - i * 1.1))
		const curl = i == 2 ? pose.beckon : 0, back = (1 - k) * 1.9, breathe = Math.sin(clock * 1.1 + i * 0.6) * 0.02
		if (k < 0.03) return []
		return limb([
			[along - 0.1, 2.12, 0.7 - back],
			[along, 2.5 + tap * 0.5 + curl * 0.1, 2.5 - back],
			[along + 0.05, 2.2 + tap + curl * 0.7, 3.0 - back + curl * 0.5],
			[along + 0.12, 2.1 - length * 0.92 * k + tap + breathe + curl * 1.9, 2.82 - back + curl * 0.32],
		], thick, thick * 0.6, 26, { deep: ([, , z]) => clamp((2.35 - z) * 0.62) })
	})
	/** One long finger that comes round the front and up. */
	const tapper = () => {
		const k = pose.tap, touch = 2.58 + (1 - pose.hit) * 0.5
		return limb([[1.2, 2.2, 0.9], [mix(1.4, 3.7, k), 2.1, 1], [mix(1.4, 3.8, k), mix(2.2, 3.7, k), 1.05], [mix(1.4, touch, k), mix(2.2, 4.25, k), 1.1]], 0.24, 0.14, 34, { deep: ([x]) => clamp((2.35 - x) * 0.62) })
	}
	const forceps = () => {
		const out = mix(-2.6, 0, pose.forceps), gap = mix(0.17, 0.03, pose.snap), beads: Bead[] = []
		for (const side of [-1, 1]) for (let i = 0; i <= 44; i++) {
			const t = i / 44, x = 1.4 + t * 2.75 + out
			const dark = clamp((2.4 - x) * 0.6)
			if (dark < 0.7) beads.push({ ...project([x, 2.42 + t * 1.15, 0.3 + side * gap * Math.sin(Math.PI * (0.16 + t * 0.78))]), r: mix(0.085, 0.045, t) * UNIT, ramp: "steel", dark: dark + 0.05 })
		}
		// Two fingers, just behind the edge, holding on.
		for (const side of [-1, 1]) beads.push(...limb([[0.9 + out, 2.15, 0.3 + side * 0.5], [1.9 + out, 2.55, 0.3 + side * 0.5], [2.5 + out, 2.75, 0.3 + side * 0.36], [2.72 + out, 2.62, 0.3 + side * 0.13]], 0.2, 0.13, 16, { deep: ([x]) => clamp((2.35 - x) * 0.62) }))
		return beads
	}

	/** The shade of the box, for things on their way in or out of it. */
	const shade = ([x, y]: P3) => y > 1.5 ? clamp((2.4 - x) * 0.62) : 0
	/** The forceps that got away: on their way down, on the page, or in its hand. */
	const dropped = () => {
		let { at, pitch, yaw } = falling(fell)
		if (sneak >= GRAB) {
			const [x, y, z] = along(HAND_PATH, creep), held = during(sneak, GRAB, GRAB + 0.35)
			at = [mix(at[0], x + 0.35, held), mix(at[1], y - mix(0.05, 0.5, creep), held), mix(at[2], z + 0.05, held)]
			yaw = LYING * creep; pitch = 0.16 * held * creep
		}
		// Whoever opens the box gets everything back in it.
		if (pressed >= 0) { const k = during(clock, pressed, pressed + 0.2); at = [mix(at[0], -1.6, k), mix(at[1], 2.3, k), mix(at[2], 0.8, k)]; yaw *= 1 - k }
		const cx = Math.cos(yaw) * Math.cos(pitch), cy = -Math.sin(pitch), cz = Math.sin(yaw) * Math.cos(pitch), beads: Bead[] = []
		for (const side of [-1, 1]) for (let i = 0; i <= 52; i++) {
			const t = i / 52, s = mix(-HALF, HALF, t), apart = side * (0.02 + 0.17 * (1 - 0.8 * during(sneak, GRAB - 0.1, GRAB + 0.1)) * Math.sin(Math.PI * t ** 0.75))
			const point: P3 = [at[0] + cx * s - Math.sin(yaw) * apart, at[1] + cy * s, at[2] + cz * s + Math.cos(yaw) * apart], dark = shade(point)
			// The ridges you hold them by.
			if (dark < 0.7) beads.push({ ...project(point), r: mix(0.12, 0.064, t) * UNIT, ramp: "steel", dark: dark + (t > 0.3 && t < 0.56 && i % 3 == 0 ? 0.22 : 0.02), at: point })
		}
		return beads
	}
	/** The hand that goes after them, walking on its fingers, with as much arm as it needs. */
	const thief = () => {
		const beads: Bead[] = [], grip = sneak >= GRAB - 0.25 ? during(sneak, GRAB - 0.25, GRAB) : 0, steps = 11
		// The gap is black until just short of the rim, so that's where it comes out of the dark.
		const deep = ([x, y]: P3) => y > 1.5 ? clamp((2.35 - x) * 1.35) : 0, black = 0.9
		const lump = (at: P3, r: number) => { const dark = deep(at); if (dark < black) beads.push({ ...project(at), r: r * UNIT, ramp: "skin", dark, at }) }
		const [x, y, z] = along(HAND_PATH, creep)
		for (let u = 0; u < creep; u += 0.012) lump(along(HAND_PATH, u), mix(0.23, 0.165, u) + 0.02 * Math.sin(u * 21))
		for (const [dx, dy, dz] of [[0, 0, 0], [0.12, 0.02, -0.16], [0.12, 0.02, 0.16], [0.2, 0, 0]]) lump([x + dx, y + dy, z + dz], 0.21)
		const hold = grip ? falling(9).at : null
		for (let i = 0; i < 4; i++) {
			// Each finger stays put while the hand moves over it, then steps.
			const s = creep * steps + [0, 0.5, 0.25, 0.75][i], step = clamp((s % 1 - 0.55) / 0.45), planted = (Math.floor(s) + smooth(step)) / steps
			const spread = (i - 1.5) * 0.24, idle = creep > 0.3 && !step || Math.abs(creep - PERCH) < 0.01 ? Math.max(0, Math.sin(clock * 7 - i * 0.9) - 0.8) * 0.5 : 0
			let tip = along(TOUCH_PATH, planted + 0.035 - Math.abs(i - 1.3) * 0.02)
			tip = [tip[0] + Math.sin(step * Math.PI) * 0.12, tip[1] + Math.sin(step * Math.PI) * 0.3 + idle, tip[2] + spread * 1.35]
			// To begin with they only hook over the edge, one after another, and stay there while the hand comes up behind.
			const perched = 1 - during(creep, 0.24, 0.36), late = [0.06, 0.02, 0, 0.04][i], back = 1 - during(creep, 0.06 + late, 0.105 + late)
			if (perched) { const edge: P3 = [2.66 - back * 1.5, [1.86, 1.68, 1.72, 1.9][i] + back * 0.5 + idle * 1.4, z + spread * 1.5]; tip = tip.map((v, k) => mix(v, edge[k], perched)) as P3 }
			if (hold) { const closed: P3 = [x + 0.3 + i * 0.09, y - 0.62, z + (i % 2 ? 0.12 : -0.12)]; tip = tip.map((v, k) => mix(v, closed[k], grip)) as P3 }
			const lift = mix(0.34, 0.12, grip)
			beads.push(...limb([[x + 0.14, y, z + spread * 0.7], [mix(x, tip[0], 0.4) + 0.16, y + lift, z + spread], [mix(x, tip[0], 0.85) + 0.2, mix(y, tip[1], 0.35) + lift * 0.8, z + spread * 1.25], tip], 0.135, 0.085, 24, { deep, black, tip: 0.68 }))
		}
		return beads
	}
	/** What they leave on the page, which is only ever in front of the box. */
	const cast = (beads: Bead[]) => { for (const { at, r } of beads) if (at && at[0] > 2.55 && at[1] < 0.7) {
		const { x, y } = project([at[0] + at[1] * 0.3, 0, at[2]]), soft = 0.62 * (1 - at[1])
		eachPixel(x + 1, y + 1, r + 1.6, (i, px, py, dx, dy) => { if ((1 - dx * dx - dy * dy) * soft > threshold(px, py)) put(i, TONES.pupil[2]) })
	} }

	const draw = () => {
		ctx.setTransform(1, 0, 0, 1, 0, 0)
		ctx.clearRect(0, 0, W, H)
		ctx.translate(LEFT, TOP)
		const press = pose.squash * 0.02
		ctx.translate(100, 179)
		ctx.scale(1 + press * 0.6, 1 - press)
		ctx.translate(-100, -179)

		const lift = -Math.max(0, pose.lid) + pose.shut * 21
		const blink = clock > blinkAt && clock < blinkAt + 0.16 ? 0.1 : 1
		// The icon's shadow: the original image with the lid cut out of it.
		ctx.save()
		ctx.beginPath()
		ctx.rect(0, 0, 200, 200)
		LID_CUT.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
		ctx.closePath()
		ctx.clip("evenodd")
		ctx.drawImage(image, 0, 0, 200, 200)
		ctx.restore()

		if (lift < -0.5) {
			path(HOLLOW)
			ctx.fillStyle = FLESH.pupil[0]
			ctx.fill()
		}
		piece(LOWER, 0)
		const inside = clamp(-lift / 8)
		if (inside > 0.05) layer(() => {
			// The way in: darkness that thins out towards the edge of the box.
			for (let y = 88; y < 142; y++) for (let x = 44; x < 156; x++) {
				const edge = 134 - Math.abs(x - 100) * 0.66, a = (1 - clamp((y - edge) / 9)) * inside
				if (a > threshold(x + LEFT, y + TOP)) put((y + TOP) * W + x + LEFT, TONES.pupil[0])
			}
			for (const side of [-1, 1]) eyeball(100 + side * 13.5, 126 + lift * 0.45, 7, pose.open * blink, 0.06)
		}, [HOLE])

		const beads = pose.fingers > 0.02 ? hand() : [], steel = pose.forceps > 0.02 ? forceps() : []
		if (beads.length) {
			const all = beads.flat()
			layer(() => shadow(all.filter(bead => bead.dark == 0)), [LOWER])
			layer(() => sculpt(all))
		}
		if (steel.length) layer(() => sculpt(steel))
		const loot = fell >= 0 && !stolen ? dropped() : [], arm = creep > 0.02 && pressed < 0 ? thief() : []
		if (loot.length || arm.length) {
			layer(() => shadow(arm.filter(({ dark, at }) => dark < 0.5 && at && at[0] < 3 && at[1] > 1.4)), [LOWER])
			layer(() => cast([...loot, ...arm]))
			layer(() => sculpt([...loot, ...arm]))
		}
		piece(UPPER, lift)

		if (pose.slots > 0.03) layer(() => { for (const { eye: [x, y] } of SLOTS) eyeball(x + pose.gazeX * 4.5, y + lift + pose.gazeX * (x < 100 ? 2.6 : -2.6), 8.5, clamp(pose.slots) * 0.8 * blink, 0.2) }, SLOTS.flatMap(slot => slot.patches), lift)
		if (pose.tap > 0.02) {
			const finger = tapper()
			layer(() => shadow(finger.slice(-9)), [UPPER], lift)
			layer(() => sculpt(finger))
		}
	}

	const tick = (now: number) => {
		frame = 0
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now
		if (!document.hidden) clock += dt
		if (clock > blinkAt + 0.16) blinkAt = clock + 2.8 + Math.random() * 4

		// The accident, and the cover-up.
		const watched = near || asleep
		if (fell < 0 && !stolen && clock > DROP_AT && !asleep && pressed < 0) fell = 0
		else if (fell >= 0 && !stolen) fell += dt
		if (stolen) scene += dt
		else if (fell > LANDED && pressed < 0) {
			if (!watched || sneak >= GRAB) sneak += dt
			else sneak = Math.min(sneak, 1.4)
			const goal = sneak >= GRAB ? 1 - clamp((sneak - RUN) / 0.6) ** 2 : watched ? 0 : PERCH * during(sneak, FEEL, FEEL + 1.25) + (0.5 - PERCH) * during(sneak, CREEP, CREEP + 1.1) + 0.5 * during(sneak, 5.6, 7)
			creep = clamp(creep + clamp(goal - creep, -dt * 3.2, dt * 1.1))
			if (sneak > RUN && creep < 0.02) { stolen = true; creep = 0; scene = 0 }
		}

		let target: Partial<Pose> = {}
		if (pressed >= 0) target = { shut: 1, squash: clock - pressed < 0.12 ? 2 : 0 }
		else if (near && !asleep) {
			// Someone's here. It keeps its hands to itself and watches; closer still, it can't resist.
			const dx = pointer.x - 100, dy = pointer.y - 120, far = Math.max(Math.hypot(dx, dy), 45)
			target = { lid: over ? 12 : 9, open: over ? 0.95 : 0.75, wide: over ? 1 : 0, gazeX: dx / far, gazeY: dy / far, fingers: over ? 1 : 0, beckon: over && clock % 1.7 < 0.55 ? 1 : 0 }
			// It can't help glancing at them.
			if (fell > LANDED && !stolen && !over && clock % 1.9 < 0.45) Object.assign(target, { gazeX: 0.9, gazeY: 0.9 })
		} else if (!asleep && !stolen) {
			const spot = { gazeX: 0.9, gazeY: 0.9 }, you = { gazeX: 0, gazeY: 0.4 }
			if (fell >= 0 && fell < LANDED) target = { lid: 4 * between(fell, 0, 1.3) }
			else if (sneak < 0.45) target = {}
			else if (sneak < 1.4) target = { lid: 9, open: 0.85, wide: 1, ...spot }
			else if (sneak < 2.3) target = { lid: 9, open: 0.8, ...you }
			else if (sneak < 4.6) target = { lid: 9, ...you }
			else if (sneak < 5.6) target = { lid: 9, open: 0.7, ...you }
			else if (sneak < GRAB) target = { lid: 9, open: 0.6, ...spot }
			else target = { lid: 9, open: sneak < RUN ? 0.85 : 0, wide: 1, ...you }
		} else if (!asleep) {
			const act = ACTS.find(({ at, length }) => scene >= at && scene < at + length)
			if (act) target = act.pose(clamp((scene - act.at) / act.length || 0))
			if (act?.length == Infinity && scene < SETTLED) { const beat = (scene - act.at) % 7.5; target.beckon = between(beat, 3, 3.5) || between(beat, 4, 4.5) }
		}

		let moving = false
		for (const key of Object.keys(REST) as (keyof Pose)[]) {
			const [stiff, damp] = key == "shut" ? [900, 38] : key == "squash" || key == "snap" || key == "hit" ? [900, 48] : key == "gazeX" || key == "gazeY" ? [260, 27] : key == "fingers" || key == "forceps" || key == "tap" ? [34, 10.5] : key == "lid" ? [60, 12.5] : [80, 15]
			speed[key] += ((target[key] ?? REST[key]) - pose[key]) * stiff * dt - speed[key] * damp * dt
			pose[key] += speed[key] * dt
			if (Math.abs(speed[key]) > 0.01) moving = true
		}
		draw()
		// Once nothing is happening, stop drawing until something does.
		const resting = !moving && !near && pressed < 0 && (asleep ? creep == 0 && (stolen || fell < 0 || fell > LANDED) : scene > SETTLED)
		if (!resting) frame = requestAnimationFrame(tick)
	}
	const wake = () => { if (!frame && !still) { last = performance.now(); frame = requestAnimationFrame(tick) } }

	const watch = (event: PointerEvent) => {
		const box = canvas.getBoundingClientRect(), scale = STAGE.width / box.width
		pointer.x = (event.clientX - box.left) * scale - LEFT
		pointer.y = (event.clientY - box.top) * scale - TOP
		const gap = Math.hypot(pointer.x - 100, pointer.y - 100), was = near
		near = !asleep && clock > 0.6 && gap < (was ? 165 : 135)
		over = gap < 82
		// If they wandered off, pick up at the end: a hand on the edge.
		if (was && !near && stolen) scene = Math.max(scene, 33.2)
		if (near || was) wake()
	}
	const visible = () => { if (!document.hidden) wake() }
	addEventListener("pointermove", watch, { passive: true })
	document.addEventListener("visibilitychange", visible)
	draw()
	wake()

	return {
		press: () => new Promise(done => {
			if (still) return done()
			near = false
			pressed = clock
			wake()
			setTimeout(done, 330)
		}),
		sleep: (value) => { asleep = value; near = false; if (!value) scene = 1; wake() },
		restart: () => {
			Object.assign(pose, REST, { shut: 1 })
			Object.assign(speed, REST)
			// By now it's had plenty of time to tidy up.
			pressed = -1; near = false; scene = 1; stolen = true; creep = 0
			draw(); wake()
		},
		stop: () => {
			cancelAnimationFrame(frame)
			frame = 0
			removeEventListener("pointermove", watch)
			document.removeEventListener("visibilitychange", visible)
		},
	}
}
