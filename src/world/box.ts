/** The icon as a 3D box: measured from caicon.webp so the two line up. One unit is a fifth of its width. */
export const BOX = { size: 5, lid: 1.95, base: 1.9, gap: 1.4 }
/** How far above the box's footprint the middle of the 200px icon is, in flattened units. */
export const ICON_CENTRE = (() => {
	const elevation = 40 * Math.PI / 180, apexInIcon = 17.8 / 19.04, middle = 100 / 19.04
	const apex = BOX.size * Math.SQRT1_2 * Math.sin(elevation) + (BOX.base + BOX.gap + BOX.lid) * Math.cos(elevation)
	return apex - (middle - apexInIcon)
})()

/** Four tones each, dark to light. The skin below refers to these by position. */
export const SKIN_COLORS: Record<string, string[]> = {
	"#f36c19": ["#c8460c", "#ea670b", "#f97713", "#ff8d2e"],
	"#fb4a1e": ["#c62a10", "#ec330d", "#fb4a1e", "#ff6a35"],
	"#2a1f4a": ["#0b0229", "#1a1038", "#2a1f4a", "#4a3f6a"],
	"#1c134f": ["#05013a", "#0c0640", "#16104f", "#2a2468"],
	"#ffc94a": ["#d9822a", "#f0a63a", "#f8c052", "#ffdf86"],
}
const ORANGE = 0, HOT = 1, LEFT = 2, RIGHT = 3, GOLD = 4

type Shape = [number, number[][]]
const square = (x: number, y: number, r = 0.067) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]]
const rect = (a0: number, b0: number, a1: number, b1: number) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]
const lidSide = (navy: number): Shape[] => [
	[ORANGE, rect(0, 0, 1, 1)], [HOT, [[.4, .66], [.6, .5], [.42, 1], [.4, 1]]], [HOT, [[.84, .62], [1, .5], [1, .8], [.84, 1]]],
	[navy, rect(0, 0, .4, 1)], [navy, [[.6, .48], [.84, .48], [.84, 1], [.42, 1]]], [navy, [[.86, 1], [1, .66], [1, 1]]],
]
const glyph = (a: number): Shape[] => [
	[ORANGE, rect(a, 0, a + .235, .5)], [LEFT, rect(a, 0, a + .16, .2)], [LEFT, rect(a, .2, a + .09, .46)], [LEFT, rect(a + .09, .3, a + .13, .4)],
]
/** Lid top, lid left, lid right, base top, base left, base right. */
const FACES: Shape[][] = [
	[
		[ORANGE, rect(0, 0, 1, 1)],
		...[[.08, .34], [.34, .08], [.35, .35], [.84, .84], [.29, .78], [.53, .775], [.78, .29], [.775, .53]].map(([x, y]): Shape => [LEFT, square(x, y)]),
		[HOT, rect(.357, .725, .463, .83)], [HOT, rect(.725, .357, .83, .463)],
	],
	lidSide(LEFT), lidSide(RIGHT),
	[[ORANGE, rect(0, 0, 1, 1)]],
	[[GOLD, rect(0, 0, 1, 1)], ...glyph(-.035), ...glyph(.61), [LEFT, rect(.2, 0, .4, 1)], [LEFT, rect(.84, 0, 1, 1)]],
	[[RIGHT, rect(0, 0, 1, 1)], [HOT, rect(.41, 0, .63, .48)]],
]
const inside = (shape: number[][], x: number, y: number) => {
	let hit = false
	for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
		const [ax, ay] = shape[i], [bx, by] = shape[j]
		if (ay > y != by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit
	}
	return hit
}
/** Which colour goes where, six faces stacked. */
export function skinPixels(n = 64) {
	const data = new Uint8Array(n * n * 6)
	FACES.forEach((shapes, face) => {
		for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [material, shape] of shapes) {
			if (inside(shape, (x + .5) / n, (y + .5) / n)) data[(face * n + y) * n + x] = material
		}
	})
	return { data, w: n, h: n * 6 }
}

/** The eight pieces: four quarters of the lid, then four of the base. `x` and `z` are -1 or 1. */
export const PIECES = [0, 1].flatMap(base => [0, 1].flatMap(qx => [0, 1].map(qz => ({ base: !!base, x: qx * 2 - 1, z: qz * 2 - 1, height: base ? BOX.base : BOX.lid }))))

export function boxMesh() {
	const v: number[] = [], index: number[] = [], s = BOX.size, h = s / 2
	PIECES.forEach(({ base, x: sx, z: sz, height }, part) => {
		const qx = sx > 0, qz = sz > 0, x0 = qx ? h : 0, z0 = qz ? h : 0
		const X = h / 2, Y = height / 2, Z = h / 2, face = base ? 3 : 0
		const add = (normal: number[], points: number[][], uv: (p: number[]) => number[]) => {
			const first = v.length / 9
			for (const p of points) v.push(...p, ...normal, ...uv(p), part)
			index.push(first, first + 1, first + 2, first, first + 2, first + 3)
		}
		const skin = (tile: number, a: number, b: number) => [Math.min(Math.max(a, 0), 1), (tile + Math.min(Math.max(b, .001), .999)) / 6]
		const ax = (p: number[]) => (p[0] + X + x0) / s, az = (p: number[]) => (p[2] + Z + z0) / s, by = (p: number[]) => (Y - p[1]) / height
		const plain = (material: number) => () => [-material - 1, 0]
		add([0, 1, 0], [[-X, Y, -Z], [-X, Y, Z], [X, Y, Z], [X, Y, -Z]], p => skin(face, ax(p), az(p)))
		add([0, 0, 1], [[-X, -Y, Z], [X, -Y, Z], [X, Y, Z], [-X, Y, Z]], qz ? p => skin(face + 1, ax(p), by(p)) : plain(GOLD))
		add([1, 0, 0], [[X, -Y, Z], [X, -Y, -Z], [X, Y, -Z], [X, Y, Z]], qx ? p => skin(face + 2, az(p), by(p)) : plain(GOLD))
		add([0, 0, -1], [[X, -Y, -Z], [-X, -Y, -Z], [-X, Y, -Z], [X, Y, -Z]], qz ? plain(GOLD) : p => skin(face + 1, ax(p), by(p)))
		add([-1, 0, 0], [[-X, -Y, -Z], [-X, -Y, Z], [-X, Y, Z], [-X, Y, -Z]], qx ? plain(GOLD) : p => skin(face + 2, az(p), by(p)))
		add([0, -1, 0], [[-X, -Y, Z], [-X, -Y, -Z], [X, -Y, -Z], [X, -Y, Z]], plain(base ? LEFT : GOLD))
	})
	return { verts: new Float32Array(v), index: new Uint16Array(index) }
}
