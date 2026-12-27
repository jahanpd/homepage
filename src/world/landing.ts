/**
 * The homepage before you open the box: the original icon, with something living in it.
 * Drawn on a small 2D canvas from the icon's own pixels, so nothing heavy loads until the click.
 */
type P = [number, number]
type Hand = "open" | "point" | "grip" | "flat"

const C = { orange: "#f36c19", deep: "#b83f0c", gold: "#ffc94a", cream: "#fff6e6", navy: "#1c134f", steel: "#c4cede" }
/** Where the 200px icon sits on the canvas, leaving room for arms. */
export const STAGE = { width: 340, height: 330, x: 70, y: 70, icon: 200 }

const LOWER: P[] = [[33, 109], [48, 99], [100, 133], [150, 99], [166, 109], [166, 136], [100, 179], [33, 136]]
const UPPER: P[] = [[100, 16], [168, 59], [168, 89], [100, 134], [31, 89], [31, 59]]
/** The lid's outline and a little more, so no fringe is left behind when it lifts. */
const LID_CUT: P[] = [[100, 14], [170, 57], [170, 95], [150, 106], [100, 136], [48, 106], [29, 95], [29, 57]]
const HOLLOW: P[] = [[48, 99], [100, 133], [150, 99], [150, 80], [100, 58], [48, 80]]

const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const wave = (t: number, beats: number) => Math.sin(t * Math.PI * 2 * beats)

/** Every number the creature's pose is made of. Acts set targets; springs do the acting. */
const REST = {
	lid: 0, slots: 0, gazeX: 0, gazeY: 0, shut: 0,
	fingers: 0, drum: 0, squash: 0,
	reach: 0, rootX: 100, rootY: 110, elbowX: 140, elbowY: 90, handX: 150, handY: 60, turn: 0,
	forceps: 0, snap: 0,
}
type Pose = typeof REST
type Act = { at: number, length: number, layer?: "behind" | "over" | "front", hand?: Hand, pose: (t: number) => Partial<Pose> }

// An invitation that escalates, then rests. `t` runs 0 to 1 through each act.
const ACTS: Act[] = [
	// A blink through the slots in the lid. If you saw it, you will doubt it.
	{ at: 1.5, length: 1.5, pose: t => ({ slots: 1, gazeX: t < 0.45 ? -1 : 0.1, gazeY: t < 0.45 ? 0 : 0.4 }) },
	// Fingertips over the rim, drumming.
	{ at: 4.2, length: 2.1, pose: t => ({ fingers: 1, drum: t > 0.4 && t < 0.85 ? 1 : 0 }) },
	// A peek under the lid.
	{ at: 7.4, length: 2.8, pose: t => ({ lid: 17, gazeX: t < 0.35 ? -0.8 : t < 0.65 ? 0.9 : 0, gazeY: t < 0.65 ? 0 : 0.5, fingers: 1 }) },
	// It has somebody's forceps. Click, click. It sees you looking.
	{
		at: 11.6, length: 3.4, layer: "over", hand: "grip",
		pose: t => ({ lid: 9, reach: t < 0.86 ? 1 : 0, rootX: 146, rootY: 100, elbowX: 190, elbowY: 112, handX: 196, handY: 62, turn: -0.35, forceps: 1, snap: (t > 0.3 && t < 0.38) || (t > 0.46 && t < 0.54) ? 1 : 0, gazeX: t < 0.66 ? 1 : 0, gazeY: t < 0.66 ? -0.4 : 0.6 }),
	},
	// A wave over the top.
	{
		at: 16.4, length: 3, layer: "behind", hand: "open",
		pose: t => ({ reach: t < 0.88 ? 1 : 0, rootX: 118, rootY: 62, elbowX: 152, elbowY: 14, handX: 150 + 9 * wave(t, 3), handY: -26, turn: 0.45 * wave(t, 3), slots: t > 0.15 ? 1 : 0, gazeY: 0.5 }),
	},
	// Knock, knock. Then it points at its own lid.
	{
		at: 21, length: 3.6, layer: "over", hand: "point",
		pose: t => {
			const hit = (t > 0.28 && t < 0.35) || (t > 0.42 && t < 0.49)
			return { reach: t < 0.88 ? 1 : 0, rootX: 128, rootY: 50, elbowX: 172, elbowY: -36, handX: 104, handY: hit ? 24 : 6, turn: Math.PI, squash: hit ? 1 : 0, slots: t > 0.55 ? 1 : 0, gazeY: 0.6 }
		},
	},
	// Fine. It flops over the edge and walks its fingers.
	{
		at: 26.8, length: 4, layer: "front", hand: "flat",
		pose: t => ({ lid: 13, reach: t < 0.9 ? 1 : 0, rootX: 96, rootY: 124, elbowX: 128, elbowY: 142, handX: 142 + 5 * wave(t, 4), handY: 188, turn: 2.7 + 0.25 * wave(t, 8), gazeX: t < 0.4 ? 0.3 : -0.2, gazeY: 0.9 }),
	},
	// And, last, a hand held out. It waits here.
	{
		at: 33, length: Infinity, layer: "front", hand: "open",
		pose: () => ({ lid: 13, reach: 1, rootX: 84, rootY: 118, elbowX: 62, elbowY: 160, handX: 96, handY: 208, turn: 3.0, gazeX: 0, gazeY: 0.7 }),
	},
]
/** After the hand has been out this long, everything holds still until you come near. */
const SETTLED = 40

/** 4x4 ordered-dither fills, in the icon's coarse grain. */
function makeDithers(ctx: CanvasRenderingContext2D) {
	const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
	return (color: string, amount: number) => {
		const tile = document.createElement("canvas")
		tile.width = tile.height = 4
		const t = tile.getContext("2d")!
		t.fillStyle = color
		bayer.forEach((threshold, i) => { if (threshold / 16 < amount) t.fillRect(i % 4, i >> 2, 1, 1) })
		return ctx.createPattern(tile, "repeat")!
	}
}

export type Landing = {
	/** Play the press-and-shut that starts the opening, then hand over. */
	press: () => Promise<void>
	sleep: (asleep: boolean) => void
	/** Come back from the world: everything still, then one blink. */
	restart: () => void
	stop: () => void
}

export function startLanding(canvas: HTMLCanvasElement, image: HTMLImageElement): Landing {
	const ctx = canvas.getContext("2d")!
	const dither = makeDithers(ctx)
	const shade = dither(C.deep, 0.5), shine = dither(C.gold, 0.4)
	const still = matchMedia("(prefers-reduced-motion: reduce)").matches

	const pose: Pose = { ...REST }, speed = Object.fromEntries(Object.keys(REST).map(key => [key, 0])) as Pose
	let clock = 0, last = performance.now(), frame = 0, act: Act | null = null, armAct: Act | null = null
	let asleep = false, pressed = -1, blinkAt = 3, near = false, over = false
	const pointer = { x: 100, y: 400, seen: -Infinity }

	const path = (points: P[], dy = 0) => {
		ctx.beginPath()
		points.forEach(([x, y], i) => i ? ctx.lineTo(x, y + dy) : ctx.moveTo(x, y + dy))
		ctx.closePath()
	}
	const dot = (x: number, y: number, r: number, fill: string | CanvasPattern) => {
		ctx.fillStyle = fill
		ctx.beginPath()
		ctx.arc(x, y, r, 0, 7)
		ctx.fill()
	}
	const piece = (points: P[], dy: number) => {
		ctx.save()
		path(points, dy)
		ctx.clip()
		ctx.drawImage(image, 0, dy, 200, 200)
		ctx.restore()
	}
	const eye = (x: number, y: number, r: number, open: number) => {
		if (open < 0.08) return
		ctx.save()
		ctx.translate(x, y)
		ctx.scale(1, open)
		dot(0, 0, r, C.cream)
		dot(pose.gazeX * r * 0.42, pose.gazeY * r * 0.42, r * 0.52, C.navy)
		dot(pose.gazeX * r * 0.42 - r * 0.18, pose.gazeY * r * 0.42 - r * 0.2, r * 0.16, C.cream)
		ctx.restore()
	}

	const alongArm = (t: number): P => {
		const u = 1 - t
		return [
			u * u * pose.rootX + 2 * u * t * pose.elbowX + t * t * pose.handX,
			u * u * pose.rootY + 2 * u * t * pose.elbowY + t * t * pose.handY,
		]
	}
	const drawArm = (from: number, to: number, hand: Hand | null) => {
		const end = Math.min(to, pose.reach)
		const steps = 26, beads: [number, number, number][] = []
		for (let i = 0; i <= steps; i++) {
			const t = mix(from, end, i / steps)
			beads.push([...alongArm(t), mix(9, 5.6, t)])
		}
		if (end <= from) return
		for (const [x, y, r] of beads) dot(x, y, r + 1.4, C.navy)
		for (const [x, y, r] of beads) dot(x, y, r, C.orange)
		for (const [x, y, r] of beads) dot(x + r * 0.35, y + r * 0.35, r * 0.62, shade)
		for (const [x, y, r] of beads) dot(x - r * 0.35, y - r * 0.35, r * 0.4, shine)
		if (hand) {
			const [x, y] = alongArm(end)
			drawHand(x, y, hand)
		}
	}
	const drawHand = (x: number, y: number, hand: Hand) => {
		ctx.save()
		ctx.translate(x, y)
		ctx.rotate(pose.turn)
		ctx.scale(1.15, 1.15)
		const spread = { open: [-0.75, -0.1, 0.55], point: [0.05], grip: [-0.3, 0.3], flat: [-0.45, 0, 0.45] }[hand]
		const curl = { open: 13, point: 15, grip: 10, flat: 12 }[hand]
		const breathe = hand == "open" ? 1.2 * Math.sin(clock * 1.96) * (clock < SETTLED || near ? 1 : 0) : 0
		const beads: [number, number, number, boolean][] = [[0, 0, 9, false]]
		for (const angle of spread) {
			beads.push([Math.sin(angle) * curl * 0.62, -Math.cos(angle) * curl * 0.62, 4.6, false])
			beads.push([Math.sin(angle) * (curl + breathe), -Math.cos(angle) * (curl + breathe), 4.6, true])
		}
		beads.push([hand == "open" ? 11 : 8.5, hand == "open" ? 0 : -4, 4.4, true])
		if (pose.forceps > 0.3) drawForceps()
		for (const [bx, by, r] of beads) dot(bx, by, r + 1.4, C.navy)
		for (const [bx, by, r, tip] of beads) dot(bx, by, r, tip ? C.gold : C.orange)
		dot(2.5, 2.5, 5.5, shade)
		dot(-3, -3, 3, shine)
		ctx.restore()
	}
	const drawForceps = () => {
		const gap = mix(6.5, 1, pose.snap)
		for (const [width, color] of [[4.4, C.navy], [2, C.steel]] as [number, string][]) {
			ctx.strokeStyle = color
			ctx.lineWidth = width
			ctx.lineCap = "round"
			for (const side of [-1, 1]) {
				ctx.beginPath()
				ctx.moveTo(0, 26)
				ctx.quadraticCurveTo(side * (gap + 3.5), -4, side * gap * 0.55, -44)
				ctx.stroke()
			}
		}
	}

	const draw = () => {
		const { width, height, x, y } = STAGE
		ctx.setTransform(1, 0, 0, 1, 0, 0)
		ctx.clearRect(0, 0, width, height)
		ctx.translate(x, y)
		const press = pose.squash * 0.03
		ctx.translate(100, 179)
		ctx.scale(1 + press * 0.6, 1 - press)
		ctx.translate(-100, -179)

		const lift = -pose.lid + pose.shut * 21
		const blink = clock > blinkAt && clock < blinkAt + 0.14 ? 0.1 : 1
		// The icon's shadow: the original image with the lid cut out of it.
		ctx.save()
		ctx.beginPath()
		ctx.rect(0, 0, 200, 200)
		LID_CUT.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))
		ctx.closePath()
		ctx.clip("evenodd")
		ctx.drawImage(image, 0, 0, 200, 200)
		ctx.restore()

		const layer = armAct?.layer
		if (layer == "behind") drawArm(0, 1, armAct!.hand!)
		if (layer == "over") drawArm(0, 0.55, null)
		// The dark inside, and the eyes in it.
		if (lift < -1) {
			path(HOLLOW)
			ctx.fillStyle = C.navy
			ctx.fill()
			const open = clamp((-lift - 4) / 9) * blink
			ctx.save()
			path(HOLLOW)
			ctx.clip()
			dot(100, 116, 26, C.orange)
			dot(108, 122, 19, shade)
			eye(86, 116, 9, open)
			eye(114, 116, 9.8, open)
			ctx.restore()
		}
		piece(LOWER, 0)
		piece(UPPER, lift)
		// Eyes in the two slanted slots, which were always going to be eyes.
		if (pose.slots > 0.05) {
			for (const [sx, sy, tilt] of [[75, 69, 0.5], [124, 69, -0.5]]) {
				ctx.save()
				ctx.translate(sx, sy + lift)
				ctx.rotate(tilt)
				ctx.beginPath()
				ctx.ellipse(0, 0, 14, 6, 0, 0, 7)
				ctx.clip()
				ctx.fillStyle = C.navy
				ctx.fillRect(-14, -6, 28, 12)
				ctx.rotate(-tilt)
				eye(0, 0, 6.4, pose.slots * blink)
				ctx.restore()
			}
		}
		if (pose.fingers > 0.03) {
			[[41, 105], [49.5, 102], [58, 107], [66, 112]].forEach(([fx, fy], i) => {
				const out = clamp(pose.fingers * 1.6 - i * 0.2)
				const tap = pose.drum * 3.4 * Math.max(0, Math.sin(clock * 13 - i * 0.9))
				if (out < 0.05) return
				dot(fx, fy - tap + 1, 5.9 * out, C.navy)
				dot(fx, fy - tap, 4.7 * out, C.gold)
				dot(fx + 1.2, fy - tap - 3.2, 3.4 * out, C.orange)
			})
		}
		if (layer == "over") drawArm(0.55, 1, armAct!.hand!)
		if (layer == "front") drawArm(0, 1, armAct!.hand!)
	}

	const tick = (now: number) => {
		frame = 0
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now
		if (!document.hidden) clock += dt
		if (clock > blinkAt + 0.14) blinkAt = clock + 2.5 + Math.random() * 3.5

		const now01 = ACTS.find(item => clock >= item.at && clock < item.at + item.length) ?? null
		let target: Partial<Pose> = {}
		if (pressed >= 0) target = { shut: 1, squash: clock - pressed < 0.12 ? 1.4 : 0 }
		else if (asleep) act = null
		else if (near) {
			// Someone's here. Stop performing and look at them.
			act = null
			const dx = pointer.x - 100, dy = pointer.y - 110, reach = Math.hypot(dx, dy) || 1
			target = { lid: over ? 22 : 17, fingers: 1, gazeX: dx / Math.max(reach, 40), gazeY: dy / Math.max(reach, 40) }
		} else {
			act = now01
			if (act) target = act.pose(clamp((clock - act.at) / act.length || 0))
			if (act?.length == Infinity && pointer.seen > clock - 6) target.gazeX = clamp((pointer.x - 100) / 160, -1, 1)
		}
		// A new arm starts from inside the box, never by sliding over from the last one.
		if (act?.layer && act != armAct && pose.reach < 0.06) {
			armAct = act
			for (const key of ["rootX", "rootY", "elbowX", "elbowY", "handX", "handY", "turn", "forceps"] as const) { pose[key] = target[key] ?? REST[key]; speed[key] = 0 }
		}
		if (act != armAct) target = { ...target, reach: 0, rootX: pose.rootX, rootY: pose.rootY, elbowX: pose.elbowX, elbowY: pose.elbowY, handX: pose.handX, handY: pose.handY, turn: pose.turn, forceps: pose.forceps }

		let moving = false
		for (const key of Object.keys(REST) as (keyof Pose)[]) {
			const [stiff, damp] = key == "shut" ? [900, 38] : key == "squash" || key == "snap" ? [1200, 50] : key == "reach" ? [70, 13] : [170, 17]
			speed[key] += ((target[key] ?? REST[key]) - pose[key]) * stiff * dt - speed[key] * damp * dt
			pose[key] += speed[key] * dt
			if (Math.abs(speed[key]) > 0.01) moving = true
		}
		draw()
		// Once nothing is happening, stop drawing until something does.
		const resting = !moving && !near && pressed < 0 && (asleep || clock > SETTLED)
		if (!resting) frame = requestAnimationFrame(tick)
	}
	const wake = () => { if (!frame && !still) { last = performance.now(); frame = requestAnimationFrame(tick) } }

	const watch = (event: PointerEvent) => {
		const box = canvas.getBoundingClientRect(), scale = STAGE.width / box.width
		pointer.x = (event.clientX - box.left) * scale - STAGE.x
		pointer.y = (event.clientY - box.top) * scale - STAGE.y
		pointer.seen = clock
		const gap = Math.hypot(pointer.x - 100, pointer.y - 100)
		const was = near
		near = !asleep && clock > 0.6 && gap < (was ? 175 : 150)
		over = gap < 80
		// If they wandered off, pick up near the end: a hand held out.
		if (was && !near) clock = Math.max(clock, 32.4)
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
		sleep: (value) => { asleep = value; near = false; if (!value) clock = 1; wake() },
		restart: () => {
			Object.assign(pose, REST, { shut: 1 })
			for (const key of Object.keys(speed) as (keyof Pose)[]) speed[key] = 0
			pressed = -1; near = false; armAct = act = null; clock = 0.9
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
