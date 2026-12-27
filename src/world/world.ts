/**
 * The world inside the box. The page stays white; the creature throws out a smaller box for
 * each project and lends you its hand to reach them with. You reach, you don't walk.
 *
 * The buttons, card and links are ordinary HTML laid over the canvas. The canvas is decoration.
 */
import { createRenderer, flatten, unflatten, ICON_SCALE, M, type Camera, type Flat, type Point } from "./gl"
import { BOX, ICON_CENTRE, PIECES } from "./box"
import { drawArm, drawHand, drawHead } from "./creature"
import { clamp, ease, faced, mix, smooth, GOLD, INK } from "./draw"
import { drawBox as boxDrawer, makeToy, type Toy, type ToyData } from "./toys"
import type { Project } from "./projects"

export type WorldData = { projects: Project[], essays: { title: string, href: string }[], toys: ToyData }
export type World = {
	/** `from` is the icon on the page, so the 3D box can start exactly on top of it. */
	open(options?: { instant?: boolean, quick?: boolean }): void
	/** Look at one project, or at everything. */
	look(id: string | null): void
	close(): Promise<void>
}
/** The page's top bar, which the box swallows on the way in and gives back on the way out. */
type Tile = { x: number, y: number, width: number, height: number, far: number }
type Word = { element: HTMLElement, color: string, x: number, y: number, width: number, height: number, plot: Plot }
type Actions = { go: (id: string) => void, back: () => void, close: () => void, list: () => void }
type Plot = {
	project: Project, x: number, z: number, flat: Flat, size: number, toy: Toy, button: HTMLButtonElement
	open: number, flood: number, near: number, stir: number
}

const END = 3.15, SPLIT = 1.35, FIRST_THROW = 2.05, BETWEEN_THROWS = 0.06, FLIGHT = 0.65
const span = (t: number, from: number, length: number) => clamp((t - from) / length)
const backOut = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2
const clunk = (t: number) => t < 0.8 ? 1.07 * smooth(t / 0.8) : 1.07 - 0.07 * smooth((t - 0.8) / 0.2)

/** Boxes lie along a curl around home, evenly spaced, so a new one just makes the curl longer. */
function curl(count: number, portrait: boolean): Flat[] {
	const [wide, tall, step, start] = portrait ? [0.74, 1.42, 226, 0.6] : [1.56, 0.92, 262, 0.66]
	const at = (a: number) => { const r = 212 + 26 * (a - start * Math.PI); return { x: r * wide * Math.cos(a), y: r * tall * Math.sin(a) } }
	const points: Flat[] = []
	for (let a = start * Math.PI; points.length < count && a < 60; a += 0.01) {
		const p = at(a), last = points.at(-1)
		if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= step) points.push(p)
	}
	return points.map(({ x, y }) => ({ x: x / ICON_SCALE, y: y / ICON_SCALE }))
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
	const element = document.createElement(tag)
	if (className) element.className = className
	if (text) element.textContent = text
	return element
}

export function createWorld(root: HTMLElement, icon: HTMLElement, data: WorldData, actions: Actions): World | null {
	const canvas = make("canvas")
	const g = createRenderer(canvas)!
	if (!g) return null
	const still = matchMedia("(prefers-reduced-motion: reduce)").matches

	// ---- the page over the canvas
	canvas.setAttribute("aria-hidden", "true")
	const title = make("h2", "w-title", "Everything in the box")
	title.tabIndex = -1
	const labels = make("div", "w-labels")
	const bubble = make("div", "w-bubble")
	bubble.setAttribute("role", "status")
	const card = make("section", "w-card")
	card.hidden = true
	const hint = make("p", "w-hint")
	const controls = make("div", "w-bar")
	const listButton = make("button", "", "list"), nextButton = make("button", "", "next"), backButton = make("button", "", "close")
	for (const button of [listButton, nextButton, backButton]) { button.type = "button"; controls.append(button) }
	listButton.setAttribute("aria-label", "Close the box and read the list")
	root.append(canvas, title, labels, card, bubble, hint, controls)

	const top = data.projects.filter(project => !project.parent)
	const find = (id: string) => data.projects.find(project => project.id == id)
	const buzz = () => { if (!still) void (navigator.userActivation?.hasBeenActive && navigator.vibrate?.(8)) }
	let sayUntil = 0
	const say = (text: string, href?: string) => {
		const element = href ? make("a", "", text) : make("span", "", text)
		if (href) (element as HTMLAnchorElement).href = href
		bubble.replaceChildren(element)
		sayUntil = clock + (href ? 9 : 2.6)
	}

	const plots: Plot[] = top.map(project => {
		const button = make("button", "w-label")
		button.type = "button"
		button.append(make("span", "", project.name))
		labels.append(button)
		const plot: Plot = {
			project, button, x: 0, z: 0, flat: { x: 0, y: 0 }, size: project.big ? 4.2 : 3.2, stir: 0, open: 0, flood: 0, near: 0,
			toy: makeToy(project, { say, buzz, show: id => showCard(plot, id) }, data.toys),
		}
		button.addEventListener("click", () => { if (!dragged) actions.go(project.id) })
		button.addEventListener("focus", () => { if (button.matches(":focus-visible")) reachFor(plot) })
		return plot
	})

	const words = make("div", "w-words")
	words.setAttribute("aria-hidden", "true")
	const mark = make("span", "w-mark")
	words.append(mark)
	root.append(words)

	// ---- state
	let bar: Tile[] = [], flying: Word[] = [], markFrom = { x: 0, y: 0 }
	let running = false, frame = 0, last = 0, lastDraw = 0, clock = 0, lastInput = 0
	let T = 0, direction = 0, speed = 1, closed: (() => void) | null = null
	let width = 1, height = 1, portrait = false, fit = 10, bounds = { left: 0, right: 0, top: 0, bottom: 0 }
	let focus: Plot | null = null, near: Plot | null = null, route: Plot[] = []
	let close = false, dragged = false, held = false, hinted = false, blinkAt = 2
	const view: Camera = { x: 0, y: 0, scale: 10, atX: 0, atY: 0 }
	let camera: Camera = view
	const pointer = { x: 0, y: 0, type: "mouse", seen: false }
	let down: { x: number, y: number, at: number, floor: boolean } | null = null
	const drift = { x: 0, y: 0 }
	let side = 1, stirAt = END + 1.5
	const hand: Point = { x: 3, y: 1, z: 3 }, target: Point = { x: 3, y: 1, z: 3 }
	let grip = 0

	const onScreen = (p: Flat): Flat => ({ x: (p.x - camera.x) * camera.scale + camera.atX, y: (p.y - camera.y) * camera.scale + camera.atY })
	const offScreen = (p: Flat): Flat => ({ x: (p.x - camera.atX) / camera.scale + camera.x, y: (p.y - camera.atY) / camera.scale + camera.y })
	const front = ({ x, z, size }: Plot) => ({ x: x + size * 0.86, z: z + size * 0.86 })

	const layout = () => {
		width = root.clientWidth; height = root.clientHeight
		portrait = width < height * 0.9
		g.resize(width, height)
		const points = curl(plots.length, portrait)
		bounds = { left: 0, right: 0, top: 0, bottom: 0 }
		plots.forEach((plot, i) => {
			plot.flat = points[i]
			Object.assign(plot, unflatten(points[i]))
			bounds.left = Math.min(bounds.left, points[i].x - plot.size * 0.75)
			bounds.right = Math.max(bounds.right, points[i].x + plot.size * 0.75)
			bounds.top = Math.min(bounds.top, points[i].y - plot.size * 1.15)
			bounds.bottom = Math.max(bounds.bottom, points[i].y + plot.size * 0.6)
		})
		fit = Math.min((width - 24) / (bounds.right - bounds.left), (height - 150) / (bounds.bottom - bounds.top), ICON_SCALE * 1.5)
	}

	/** Where the camera would like to be. */
	const wanted = (): Camera => {
		const middle = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 }
		if (focus) {
			const { x, z, size, project } = focus, wide = width > 760
			const cardHeight = card.offsetHeight + 84
			const room = wide ? height : height - cardHeight
			const tall = { chest: 2.6, artery: 3.1, drawers: 2.7, beads: 3.1 }[project.toy as string] ?? 2.9
			const scale = Math.min((wide ? width * 0.6 : width * 0.96) / (size * 2.9), room * 0.94 / (size * tall), ICON_SCALE * 4)
			const lift = project.toy == "artery" || project.toy == "beads" ? 0.72 : project.toy == "chest" ? 0.05 : project.toy == "sheet" ? 0.15 : 0.35
			const closer = focus.toy.focus?.()
			const p = closer ? flatten(x + closer.x, closer.y, z + closer.z) : flatten(x, size * lift, z)
			return { ...p, scale: scale * (closer?.closer ?? 1), atX: wide ? width * 0.62 : width / 2, atY: wide ? height * 0.5 : room * 0.52 + 6 }
		}
		if (close) return { ...flatten(hand.x, 0, hand.z), scale: Math.max(fit, ICON_SCALE * 0.98), atX: width / 2, atY: height * 0.42 }
		// Everything in view, leaning a little towards the pointer.
		const lean = pointer.seen && pointer.type == "mouse" && !still ? { x: pointer.x / width - 0.5, y: pointer.y / height - 0.5 } : { x: 0, y: 0 }
		return { x: middle.x + lean.x * 2.4, y: middle.y + lean.y * 1.6, scale: fit, atX: width / 2, atY: height / 2 - 40 }
	}

	// ---- the card
	const showCard = (plot: Plot, id: string | null) => {
		if (focus != plot) return
		const project = (id && find(id)) || plot.project, toy = plot.toy
		card.style.setProperty("--main", project.colors[0])
		const heading = make("h2", "", project.name)
		heading.tabIndex = -1
		card.replaceChildren(heading, make("p", "", project.text))
		if (project.toy == "sheet") {
			const list = make("ul")
			for (const essay of data.essays.slice(0, 5)) {
				const item = make("li"), link = make("a", "", essay.title)
				link.href = essay.href
				item.append(link)
				list.append(item)
			}
			card.append(list)
		}
		const row = make("div", "w-row")
		const doors = project.href ? [project] : data.projects.filter(child => child.parent == project.id)
		for (const { href, link, name } of doors) {
			const a = make("a", "w-go", doors.length > 1 ? name : link)
			a.href = href!
			row.append(a)
		}
		const act = make("button", "w-act", toy.verb())
		act.type = "button"
		act.addEventListener("click", () => toy.act())
		row.append(act)
		card.append(row)
		card.hidden = false
		card.classList.remove("w-in")
		void card.offsetWidth
		card.classList.add("w-in")
	}

	const reachFor = (plot: Plot | null) => {
		if (!plot) return
		const p = front(plot)
		target.x = p.x; target.z = p.z
		lastInput = clock
	}

	// ---- input
	const overUi = (event: Event) => (event.target as Element).closest?.(".w-card, .w-bar, .w-bubble a")
	const onDown = (event: PointerEvent) => {
		lastInput = clock
		if (T < END || direction < 0) { speed = 6; return }
		Object.assign(pointer, { x: event.clientX, y: event.clientY, type: event.pointerType, seen: true })
		dragged = false
		if (overUi(event) || !event.isPrimary) return
		// Leave the edges of a phone to the system's own back gesture.
		if (event.pointerType != "mouse" && (event.clientX < 20 || event.clientX > width - 20)) return
		down = { x: event.clientX, y: event.clientY, at: performance.now(), floor: false }
		drift.x = drift.y = 0
		if (focus) {
			const at = local(focus), { size } = focus
			if (Math.abs(at.x) < size * 1.5 && at.y > -size * 1.4 && at.y < size * 2.3) { held = true; focus.toy.press?.(at) }
			else down.floor = true
		} else down.floor = !(event.target as Element).closest?.(".w-label")
	}
	const onMove = (event: PointerEvent) => {
		const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y
		Object.assign(pointer, { x: event.clientX, y: event.clientY, type: event.pointerType, seen: true })
		lastInput = clock
		if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) dragged = true
		if (T < END || focus) return
		if (event.pointerType == "mouse") {
			const floor = unflatten(offScreen(pointer))
			target.x = floor.x; target.z = floor.z
		} else if (down && dragged) {
			// Like a trackpad: the hand moves with your thumb, but never under it.
			close = true
			const k = 1.3 / camera.scale, step = unflatten({ x: dx * k, y: dy * k })
			target.x += step.x; target.z += step.z
			drift.x = mix(drift.x, dx, 0.5); drift.y = mix(drift.y, dy, 0.5)
			const p = flatten(target.x, 0, target.z)
			Object.assign(target, unflatten({ x: clamp(p.x, bounds.left, bounds.right), y: clamp(p.y, bounds.top, bounds.bottom + 1) }))
		}
	}
	const onUp = (event: PointerEvent) => {
		if (!down) return
		const { floor } = down, cancelled = event.type == "pointercancel"
		down = null
		if (held) { held = false; focus?.toy.release?.(); return refreshVerb() }
		if (cancelled) return
		if (focus) { if (floor && !dragged) actions.back(); return }
		if (pointer.type == "mouse") return
		if (!dragged) { if (floor) { close = false } return }
		// A flick hops to the next box that way; a slow stop near one settles on it.
		const fast = Math.hypot(drift.x, drift.y)
		const from = flatten(target.x, 0, target.z)
		if (fast > 7) reachFor(towards(from, drift))
		else {
			const nearest = closest(target)
			if (nearest && Math.hypot(nearest.x - target.x, nearest.z - target.z) < 7) reachFor(nearest)
		}
	}
	const local = (plot: Plot): Flat => {
		const at = offScreen(pointer)
		return { x: at.x - plot.flat.x, y: plot.flat.y - at.y }
	}
	const closest = (p: { x: number, z: number }) => plots.reduce((best, plot) => Math.hypot(plot.x - p.x, plot.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z) ? plot : best)
	/** The next box in roughly this direction. */
	const towards = (from: Flat, way: Flat, not: Plot | null = null) => {
		let best: Plot | null = null, score = Infinity
		for (const plot of plots) {
			if (plot == not) continue
			const dx = plot.flat.x - from.x, dy = plot.flat.y - from.y, distance = Math.hypot(dx, dy)
			const straight = (dx * way.x + dy * way.y) / (distance * Math.hypot(way.x, way.y) || 1)
			if (distance > 1.5 && straight > 0.5 && distance / straight ** 2 < score) { best = plot; score = distance / straight ** 2 }
		}
		return best
	}
	const ARROWS: Record<string, Flat> = {
		ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
		w: { x: 0, y: -1 }, s: { x: 0, y: 1 }, a: { x: -1, y: 0 }, d: { x: 1, y: 0 },
	}
	const onKey = (event: KeyboardEvent) => {
		if (event.metaKey || event.ctrlKey || event.altKey) return
		lastInput = clock
		if (T < END && direction > 0 && event.key != "Tab") speed = 6
		if (event.key == "Escape") { event.preventDefault(); return actions.back() }
		const way = ARROWS[event.key]
		if (way) {
			event.preventDefault()
			const from = focus ?? plots.find(plot => plot.button == document.activeElement)
			const next = towards(from ? from.flat : { x: 0, y: 0 }, way, from)
			if (!next) return
			if (focus) actions.go(next.project.id)
			else { next.button.focus(); reachFor(next) }
		}
		if ((event.key == "Enter" || event.key == " ") && focus && !(event.target as Element).closest?.("a, button")) {
			event.preventDefault()
			focus.toy.act()
			refreshVerb()
		}
	}
	const refreshVerb = () => {
		const act = card.querySelector(".w-act")
		if (act && focus && act.textContent != focus.toy.verb()) act.textContent = focus.toy.verb()
	}
	const onResize = () => { layout(); if (T >= END) takeBar(); wake() }
	const onVisible = () => { if (!document.hidden) wake() }

	backButton.addEventListener("click", () => actions.back())
	listButton.addEventListener("click", () => actions.list())
	nextButton.addEventListener("click", () => actions.go(plots[(focus ? plots.indexOf(focus) + 1 : 0) % plots.length].project.id))
	root.addEventListener("pointerdown", onDown)
	root.addEventListener("contextmenu", event => { if (!overUi(event)) event.preventDefault() })

	// ---- drawing
	const drawHome = () => {
		const turnLid = clunk(span(T, 0.18, 0.42)) * Math.PI / 2, turnBase = -clunk(span(T, 0.6, 0.35)) * Math.PI / 2
		const rise = smooth(span(T, 0.6, 0.35)) * 3.1
		g.pool(0.2, 0.2, 4.1, 3.4, "#7ba6bd", { alpha: 0.5 })
		g.home(PIECES.map(({ base, x, z, height }, i) => {
			if (base) return new M().ry(turnBase).t(x * BOX.size / 4, height / 2, z * BOX.size / 4)
			const b = backOut(span(T, SPLIT + i * 0.045, 0.45)), out = Math.max(0, b)
			// Each quarter slides to the middle of its own side and folds out: a pinwheel, then a flower.
			// The two nearest open flattest, so the creature can see over them.
			const nx = x == z ? x : 0, nz = x == z ? 0 : z, half = BOX.size / 2, along = half / 2 * (1 - clamp(out))
			const y = mix(BOX.base + rise, BOX.base, clamp(out)), droop = nx + nz > 0 ? 2.75 : 2.05, way = Math.atan2(nx, nz)
			return new M().ry(turnLid).t(nx ? nx * half : x * along, y, nz ? nz * half : z * along).ry(way).rx(out * droop).ry(-way).t(-nx * half / 2, height / 2, -nz * half / 2)
		}), 1 - span(T, 0.1, 0.3))
		if (T > 0.6) g.cube(new M().t(0, BOX.base, 0).s(BOX.size * 0.8, 0.05, BOX.size * 0.8), INK, -0.4)
		// Light spilling out as it opens.
		const glow = span(T, 0.6, 0.3) * (1 - span(T, SPLIT + 0.55, 0.5))
		if (glow > 0) g.pool(0, 0, 9 * glow, 8, GOLD, { alpha: 0.6 * glow })
	}

	/** Cut the top bar into tiles that can be drawn exactly over it, and lift its words off. */
	const takeBar = () => {
		bar = []; flying = []
		words.replaceChildren(mark)
		const nav = document.querySelector("body > nav")
		if (!nav || still) return
		const box = nav.getBoundingClientRect(), home = icon.getBoundingClientRect(), scale = ICON_SCALE * home.width / 200
		const middle = { x: home.left + home.width / 2, y: home.top + home.height / 2 }
		const across = Math.round(box.width / (box.width > 700 ? 40 : 33)), down = Math.max(2, Math.round(box.height / 38))
		const w = box.width / across, h = box.height / down
		for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
			const x = (box.left + (i + 0.5) * w - middle.x) / scale, y = (box.top + (j + 0.5) * h - middle.y) / scale - ICON_CENTRE
			bar.push({ x, y, width: w / scale, height: h / scale, far: Math.hypot(x, y) })
		}
		const furthest = Math.max(...bar.map(tile => tile.far)), nearest = Math.min(...bar.map(tile => tile.far))
		for (const tile of bar) tile.far = (tile.far - nearest) / (furthest - nearest || 1)
		for (const link of nav.querySelectorAll("a")) {
			const range = document.createRange()
			range.selectNodeContents(link)
			const at = range.getBoundingClientRect(), path = new URL(link.href).pathname
			const plot = plots.find(({ project }) => project.href?.startsWith("/") && project.href.split("#")[0] == path)
			if (path == "/") { mark.textContent = link.textContent!.trim(); markFrom = { x: at.left, y: at.top }; mark.style.font = getComputedStyle(link).font; continue }
			if (!plot) continue
			const element = make("span", "", link.textContent!.trim())
			element.style.font = getComputedStyle(link).font
			words.append(element)
			flying.push({ element, color: getComputedStyle(link).color, x: at.left, y: at.top, width: at.width, height: at.height, plot })
		}
	}
	/** Shaken loose when the lid slams, then breathed in through the gap. */
	const drawBar = () => {
		if (!bar.length || T > SPLIT + 0.1) return
		// Flat to the screen: across, up, and towards you.
		const S = Math.sin(40 * Math.PI / 180), C = Math.cos(40 * Math.PI / 180), k = Math.SQRT1_2
		const crack = smooth(span(T, 0.04, 0.3))
		bar.forEach(({ x, y, width, height, far }, i) => {
			const jolt = Math.sin(span(T, far * 0.22, 0.3) * Math.PI) * (1 - far * 0.55), odd = Math.sin(i * 12.9)
			const t = span(T, 0.42 + far * 0.34 + odd * 0.03, 0.56), pull = t * t * (2.2 * t - 1.2)
			if (t >= 1) return
			// Spiral in towards the mouth of the box.
			const mouth = flatten(0, BOX.base + 1.2, 0), dx = x - mouth.x, dy = y - mouth.y, turn = pull * (1.5 + odd * 0.25), near = 1 - pull
			const px = mouth.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * near, py = mouth.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * near - jolt * 0.28 + crack * (1 - t) * odd * 0.06
			const depth = mix(14, (BOX.base + 1.2) * S, smooth(clamp(pull))), size = mix(1, 0.3, clamp(pull)) * (1 - crack * 0.07)
			const m = new M().t(px * k + py * S * k + depth * C * k, -py * C + depth * S, -px * k + py * S * k + depth * C * k)
			g.cube(faced(m).rx(-40 * Math.PI / 180).rz(-turn + odd * pull * 3).rx(pull * 5 * odd + jolt * 0.25).s(width * size + (1 - crack) * 0.03, height * size + (1 - crack) * 0.03, 0.12 + crack * 0.4), "#00bba7", 0.02)
		})
	}
	/** The bar's words go in with it, and come out as the names of the boxes they lead to. */
	const placeWords = () => {
		const on = T > 0 && T < END
		words.classList.toggle("w-on", !still)
		const away = smooth(span(T, 0.25, 0.9)), shown = !focus && direction >= 0 || T < END
		mark.style.transform = `translate(${mix(markFrom.x, 16, away)}px, ${mix(markFrom.y, 14, away)}px)`
		const paler = Math.round((1 - span(T, 0.35, 0.5)) * 100)
		mark.style.color = `color-mix(in srgb, #fff ${paler}%, #1c134f)`
		mark.style.opacity = shown ? "1" : "0"
		const mouth = onScreen(flatten(0, BOX.base + 1.2, 0))
		flying.forEach(({ element, color, x, y, width, height, plot }, i) => {
			const inward = span(T, 0.4 + i * 0.07, 0.6), start = FIRST_THROW + plots.indexOf(plot) * BETWEEN_THROWS, out = span(T, start, FLIGHT)
			let px = x + width / 2, py = y + height / 2, scale = 1, seen = on || T == 0 ? 1 : 0
			if (out <= 0) {
				const pull = inward ** 3
				px = mix(px, mouth.x, pull); py = mix(py - Math.sin(span(T, 0.05, 0.3) * Math.PI) * 5, mouth.y, pull)
				scale = mix(1, 0.2, pull); if (inward >= 1) seen = 0
			} else {
				const k = smooth(out), at = onScreen(flatten(plot.x * k, Math.sin(out * Math.PI) * 7, plot.z * k))
				px = at.x; py = at.y + (plot.size * camera.scale * 0.52 + 12) * k; scale = mix(0.3, 0.86, k)
			}
			element.style.transform = `translate(${px - width / 2}px, ${py - height / 2}px) scale(${scale})`
			element.style.color = `color-mix(in srgb, ${color} ${out > 0 ? 0 : paler}%, #1c134f)`
			element.style.opacity = String(seen)
		})
	}

	/** How far apart the lumps of its arm are, in units. */
	const BEAD = 0.11
	let wide = 0
	const drawCreature = () => {
		const up = backOut(span(T, SPLIT + 0.35, 0.45))
		if (T < SPLIT + 0.35) return
		const sway = still ? 0 : Math.sin(clock * 1.9) * 0.05
		const p = onScreen(flatten(hand.x, 1, hand.z)), home = onScreen({ x: 0, y: -2 })
		const far = Math.hypot(p.x - home.x, p.y - home.y) || 1
		const look = T < END ? { x: 0, y: 0.1 } : { x: (p.x - home.x) / Math.max(far, 60), y: -(p.y - home.y) / Math.max(far, 60) }
		const body = faced(new M().t(0, mix(0.6, 2.75, up) + sway, 0)).ry(look.x * 0.45).rz(-look.x * 0.06)
		const blink = clock > blinkAt && clock < blinkAt + 0.13 ? 0.1 : 1
		if (clock > blinkAt + 0.13) blinkAt = clock + 2 + Math.random() * 4
		wide = ease(wide, focus || near ? 1 : 0, 8, 1 / 60)
		drawHead(g, body, { up, clock: still ? 0 : clock, look, open: blink * mix(0.78, 0.94, wide), wide })
	}

	const reachOut = () => {
		const reach = smooth(span(T, END - 0.45, 0.45))
		if (reach <= 0) return
		const far = Math.hypot(hand.x, hand.z) || 1, dx = hand.x / far, dz = hand.z / far
		// It has two shoulders, and uses whichever is nearer.
		side = ease(side, hand.x - hand.z > 0.6 ? 1 : hand.x - hand.z < -0.6 ? -1 : Math.sign(side) || 1, 9, 1 / 60)
		const points: Point[] = [{ x: side * 0.85, y: 2.3, z: -side * 0.85 }, { x: dx * 2.2 + side * 1.3, y: 3, z: dz * 2.2 - side * 1.3 }, { x: dx * 5.4 + side * 0.7, y: 0.45, z: dz * 5.4 - side * 0.7 }]
		if (far < 6.4) points.length = 2
		let from: Flat = { x: 0, y: 0 }
		for (const plot of near && !route.includes(near) ? [...route, near] : route) {
			const p = front(plot), { size, x, z, flat } = plot
			// Coming from behind, go around the box, not through it.
			if (flat.y > from.y + 2) { const right = from.x > flat.x ? 1 : -1; points.push({ x: x + size * (right > 0 ? 0.85 : -0.62), y: 0.4, z: z + size * (right > 0 ? -0.62 : 0.85) }) }
			from = flat
			// Stop short of the hand, or it doubles back on itself.
			if (Math.hypot(p.x - hand.x, p.z - hand.z) > (plot == focus && plot.project.toy == "chest" ? 9 : 2.4)) points.push({ x: p.x, y: 0.4, z: p.z })
		}
		points.push({ x: hand.x, y: hand.y, z: hand.z })
		const beads: Point[] = []
		for (let i = 0; i < points.length - 1; i++) {
			const [p, q, r, s] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
			const count = Math.max(2, Math.ceil(Math.hypot(r.x - q.x, r.y - q.y, r.z - q.z) / BEAD))
			for (let j = 0; j < count; j++) {
				const t = j / count
				const curve = (a: number, b: number, c: number, d: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
				beads.push({ x: curve(p.x, q.x, r.x, s.x), y: Math.max(0.25, curve(p.y, q.y, r.y, s.y)), z: curve(p.z, q.z, r.z, s.z) })
			}
		}
		const shown = Math.min(beads.length, Math.ceil(beads.length * reach))
		drawArm(g, beads.slice(0, shown), 0.4, 0.25, BEAD)
		const tip = reach < 1 ? beads[Math.max(0, shown - 1)] : hand, before = beads[Math.max(0, shown - 11)]
		const a = flatten(tip.x, tip.y, tip.z), b = flatten(before.x, before.y, before.z)
		const lean = clamp((a.x - b.x) * 0.5, -0.9, 0.9)
		const palm = faced(new M().t(tip.x, tip.y + 0.1, tip.z)).rx(-0.5).rz(-lean)
		grip = ease(grip, held || focus ? 1 : 0, 12, 1 / 60)
		drawHand(g, palm.s(1.12), { grip, clock: still ? 0 : clock, thumb: hand.x - hand.z > 0 ? -1 : 1 })
	}

	const drawPlots = (dt: number): Point | undefined => {
		let hold: Point | undefined
		const cover = Math.hypot(width, height) / camera.scale * 1.7
		for (const [i, plot] of plots.entries()) {
			const start = FIRST_THROW + i * BETWEEN_THROWS, t = span(T, start, FLIGHT), landed = span(T, start + FLIGHT - 0.05, 0.4)
			plot.flood = ease(plot.flood, plot == focus ? 1 : 0, still ? 60 : plot == focus ? 6 : 8, dt)
			plot.open = ease(plot.open, plot == focus && plot.flood > 0.3 ? 1 : 0, still ? 60 : 4.5, dt)
			plot.stir = Math.max(0, plot.stir - dt)
			plot.near = ease(plot.near, plot == near || plot == focus || plot.stir > 0 ? 1 : 0, 9, dt)
			if (t <= 0) continue
			const { x, z, size, project: { colors } } = plot
			// Its own colour, soaking into the page.
			if (plot != focus) g.pool(x, z, backOut(landed) * size * 1.42 * (1 + plot.near * 0.1) + plot.flood * cover * 0.4, size, plot.project.toy == "artery" ? colors[2] : colors[0], { alpha: 0.72, light: 0.62 })
		}
		if (focus) {
			const { x, z, size, flood, project: { colors, toy } } = focus
			const grown = smooth(flood) * cover + size * 1.5
			const dark = toy == "artery"
			g.pool(x, z, grown, size * 2, colors[0], dark ? { light: 0.12, rings: 0.1 } : { light: 0.52, rings: 0.14 })
			// A pale stage to stand on, so the box doesn't sink into its own colour.
			g.pool(x, z, size * 2.15 * smooth(flood), size * 0.7, dark ? "#262b45" : colors[1], { light: dark ? 0.35 : 0.62, alpha: 0.96 })
		}
		for (const [i, plot] of plots.entries()) {
			const t = span(T, FIRST_THROW + i * BETWEEN_THROWS, FLIGHT)
			if (t <= 0) continue
			const { x, z, size, project, toy } = plot, k = smooth(t)
			const nervous = still || plot == focus ? 0 : plot.near * Math.sin(clock * 17) * 0.035
			const hop = still ? 0 : plot == focus ? 0 : plot.near * 0.22
			g.pool(x * k + 0.1, z * k + 0.1, size * 0.98 * k, size * 0.55, "#120a34", { alpha: 0.5 * k, light: 0.2 })
			let m = new M().t(x * k, Math.sin(t * Math.PI) * 7 + mix(2, 0, k) + hop, z * k)
			if (t < 1) m = m.t(0, size / 2, 0).rx(t * Math.PI * 2).s(mix(0.15, 1, k)).t(0, -size / 2, 0)
			else if (nervous) m = m.rz(nervous)
			const isFocus = plot == focus
			const grabbed = isFocus || plot.open > 0.02 || project.toy == "chest" || project.toy == "drawers"
				? toy.draw({ g, m, size, time: clock, dt, open: plot.open, focus: isFocus, held: isFocus && held, pointer: isFocus ? local(plot) : { x: 0, y: 0 }, pull: down && isFocus ? { x: (pointer.x - down.x) / camera.scale, y: -(pointer.y - down.y) / camera.scale } : { x: 0, y: 0 }, still })
				: shut(plot, m)
			if (isFocus && grabbed && plot.open > 0.6) hold = grabbed
		}
		return hold
	}
	/** A closed box you haven't chosen. If your hand is near, something looks out of it. */
	const shut = ({ size, project, near }: Plot, m: M) => {
		const p = flatten(hand.x, hand.y, hand.z), q = flatten(m.at().x, size, m.at().z)
		drawBox(m, size, project.colors, near, { x: clamp((p.x - q.x) / 3, -1, 1), y: clamp((q.y - p.y) / 3, -1, 1) })
	}
	const drawBox = (m: M, size: number, colors: string[], eyes: number, look: Flat) => boxDrawer(g, m, size, colors, { eyes: eyes * (clock % 3.7 < 0.12 ? 0.15 : 1), look })

	const placeLabels = () => {
		const ready = T >= END && direction >= 0
		labels.classList.toggle("w-on", ready && !focus)
		if (ready && !focus) for (const { button, flat, size } of plots) {
			const p = onScreen(flat), w = Math.max(56, size * camera.scale * 1.45), h = size * camera.scale * 1.72
			button.style.width = `${w}px`
			button.style.height = `${h}px`
			button.style.transform = `translate(${Math.round(p.x - w / 2)}px, ${Math.round(p.y - h * 0.7)}px)`
			// Names near the edge of a phone tuck themselves back in.
			const name = button.firstElementChild as HTMLElement, half = name.offsetWidth / 2 + 6
			name.style.translate = `${Math.round(clamp(p.x, half, width - half) - p.x)}px 100%`
		}
		for (const plot of plots) plot.button.classList.toggle("w-near", plot == near)
		const talking = !!focus && clock < sayUntil && bubble.childElementCount > 0
		bubble.classList.toggle("w-on", talking)
		if (talking) {
			const p = onScreen(flatten(focus!.x, focus!.size * ({ artery: 2.35, beads: 2.75 }[focus!.project.toy as string] ?? 1.45), focus!.z))
			const half = bubble.offsetWidth / 2
			bubble.style.transform = `translate(${Math.round(clamp(p.x, half + 10, width - half - 10) - half)}px, ${Math.round(Math.max(12, p.y - bubble.offsetHeight))}px)`
		}
	}

	const tick = (now: number) => {
		frame = 0
		if (!running || document.hidden) return
		// When nobody has touched anything for a while, slow right down to save the battery.
		const idle = clock - lastInput > 10 && T >= END
		if (idle && now - lastDraw < 60) { frame = requestAnimationFrame(tick); return }
		const dt = Math.min(0.07, (now - last) / 1000)
		last = lastDraw = now
		clock += dt
		T = clamp(T + direction * dt * speed, 0, END)
		if (T >= END) speed = 1

		const want = wanted(), rate = still ? 60 : close && !focus ? 9 : 4.6
		for (const key of ["x", "y", "scale", "atX", "atY"] as const) view[key] = ease(view[key], want[key], rate, dt)
		const out = still && direction > 0 ? 1 : smooth(span(T, SPLIT + 0.5, 1.15))
		if (out < 1) {
			const box = icon.getBoundingClientRect(), frameBox = root.getBoundingClientRect()
			const start: Camera = { x: 0, y: -ICON_CENTRE, scale: ICON_SCALE * box.width / 200, atX: box.left - frameBox.left + box.width / 2, atY: box.top - frameBox.top + box.height / 2 }
			camera = { x: mix(start.x, view.x, out), y: mix(start.y, view.y, out), scale: mix(start.scale, view.scale, out), atX: mix(start.atX, view.atX, out), atY: mix(start.atY, view.atY, out) }
		} else camera = view

		if (T >= END && !focus) {
			const nearest = closest(target)
			near = Math.hypot(nearest.x + nearest.size * 0.3 - target.x, nearest.z + nearest.size * 0.3 - target.z) < nearest.size * 1.25 ? nearest : null
			// Going back the way you came reels the arm in.
			const seen = near ? route.indexOf(near) : -1
			if (seen >= 0) route.length = seen + 1
			if (Math.hypot(target.x, target.z) < 5) route = []
		}

		// Something moves in one of the other boxes, now and then. It is behind everything.
		if (!still && !focus && clock > stirAt && T >= END) {
			stirAt = clock + 1.6 + Math.random() * 2.6
			plots[Math.floor(Math.random() * plots.length)].stir = 1.1
		}

		drawBar()
		drawHome()
		const hold = drawPlots(dt)
		const goal = hold ?? { ...target, y: near || focus ? 1.15 : 0.8 }
		const pace = still ? 60 : held ? 22 : focus ? 7 : 11
		hand.x = ease(hand.x, goal.x, pace, dt); hand.y = ease(hand.y, goal.y, pace, dt); hand.z = ease(hand.z, goal.z, pace, dt)
		drawCreature()
		reachOut()
		g.draw(camera)
		placeLabels()
		placeWords()
		if (focus) refreshVerb()

		if (!hinted && T >= END && clock - lastInput > 3.5 && !focus) {
			hinted = true
			hint.textContent = matchMedia("(hover: none)").matches ? "Drag to reach. Tap to open." : "Move. Click. Pull things. Or use the arrow keys."
			hint.classList.add("w-on")
		} else if (hinted && clock - lastInput < 0.2) hint.classList.remove("w-on")

		if (direction < 0 && T <= 0) { running = false; return closed?.() }
		frame = requestAnimationFrame(tick)
	}
	const wake = () => { if (running && !frame) { last = performance.now(); frame = requestAnimationFrame(tick) } }

	return {
		open({ instant = false, quick = false } = {}) {
			root.hidden = false
			layout()
			takeBar()
			closed?.(); closed = null
			T = instant || still ? END : 0
			direction = 1; speed = quick ? 1.9 : 1
			focus = near = null; route = []; close = held = false; card.hidden = true
			Object.assign(view, wanted())
			// Start by reaching for the first box, so there's something to follow.
			reachFor(plots[0])
			Object.assign(hand, { x: 1.6, y: 2, z: 1.6 })
			running = true
			backButton.textContent = "close"
			nextButton.hidden = true
			addEventListener("pointermove", onMove, { passive: true })
			addEventListener("pointerup", onUp)
			addEventListener("pointercancel", onUp)
			document.addEventListener("keydown", onKey)
			addEventListener("resize", onResize)
			document.addEventListener("visibilitychange", onVisible)
			title.focus({ preventScroll: true })
			// Draw the first frame now, so the real bar can go in the same breath.
			cancelAnimationFrame(frame)
			last = performance.now()
			tick(last)
		},
		look(id) {
			const project = id ? find(id) : undefined
			const plot = project ? plots.find(({ project: { id } }) => id == (project.parent ?? project.id)) ?? null : null
			const before = focus
			if (plot != before) before?.toy.reset?.()
			held = false
			focus = plot
			sayUntil = 0
			hint.classList.remove("w-on")
			backButton.textContent = plot ? "back" : "close"
			nextButton.hidden = !plot
			lastInput = clock
			if (plot) {
				if (T < END) speed = 6
				near = plot
				if (plot != route.at(-1)) { const seen = route.indexOf(plot); if (seen >= 0) route.length = seen + 1; else route = [...route, plot].slice(-12) }
				reachFor(plot)
				if (project!.parent) plot.toy.show?.(project!.id)
				showCard(plot, project!.id)
				card.querySelector("h2")?.focus({ preventScroll: true })
			} else {
				card.hidden = true
				before?.button.focus({ preventScroll: true })
			}
			wake()
		},
		close() {
			focus?.toy.reset?.()
			focus = near = null; card.hidden = true; held = false
			hint.classList.remove("w-on")
			direction = -1; speed = 2.3
			if (still) T = 0
			removeEventListener("pointermove", onMove)
			removeEventListener("pointerup", onUp)
			removeEventListener("pointercancel", onUp)
			document.removeEventListener("keydown", onKey)
			removeEventListener("resize", onResize)
			document.removeEventListener("visibilitychange", onVisible)
			return new Promise(done => {
				closed = () => { closed = null; root.hidden = true; done() }
				wake()
				// If the tab is hidden the loop is asleep, so don't wait for it.
				if (document.hidden) { running = false; closed() }
			})
		},
	}
}
