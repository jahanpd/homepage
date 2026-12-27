import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { drag } from 'd3-drag';
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import type { ZKGraphData, ZKNote } from '../lib/zkGraph';

// Tailwind's teal ramp, to match the rest of the site. More links = deeper teal.
const NODE_FILLS = ["#99f6e4", "#5eead4", "#2dd4bf", "#14b8a6", "#0d9488", "#0f766e"]
const TEAL = { line: "#99d5cd", active: "#0d9488", ring: "#0f766e", ink: "#134e4a" }
const FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace'
const FADED = 0.16
const SIDES = ["below", "above", "right", "left"] as const

type Node = SimulationNodeDatum & {
	i: number
	note: ZKNote
	near: Set<number>
	r: number
	fill: string
	x: number
	y: number
	/** Where it is drawn, after the entrance and idle drift */
	sx: number
	sy: number
	delay: number
	born: number
	/** Eased towards their targets every frame */
	alpha: number
	grow: number
	labelAlpha: number
	labelOn: boolean
	labelWidth: number
	side: typeof SIDES[number]
}
type Link = { source: Node, target: Node, glow: number, alpha: number }
type Box = [number, number, number, number]

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const easeOutBack = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

function shorten(title: string) {
	return title.length > 34 ? title.slice(0, 32).trimEnd() + "…" : title
}

/** Lay the network out up front, so it opens settled instead of jiggling into place. */
function layOut(graph: ZKGraphData, aspect: number) {
	const near = graph.notes.map(() => new Set<number>())
	for (const [a, b] of graph.links) { near[a].add(b); near[b].add(a) }
	const nodes = graph.notes.map((note, i) => ({
		i, note, near: near[i],
		r: 5 + 2.6 * Math.sqrt(near[i].size),
		fill: NODE_FILLS[Math.min(near[i].size, NODE_FILLS.length - 1)],
		sx: 0, sy: 0, delay: 0, born: 0, alpha: 1, grow: 0, labelAlpha: 0, labelOn: false, labelWidth: 0, side: "below",
	}) as unknown as Node)
	const links: Link[] = graph.links.map(([a, b]) => ({ source: nodes[a], target: nodes[b], glow: 0, alpha: 1 }))
	const sim = forceSimulation(nodes)
		.force("link", forceLink<Node, Link>(links).distance(62).strength(0.55))
		.force("charge", forceManyBody<Node>().strength(node => node.near.size ? -230 : -110).distanceMax(420))
		.force("collide", forceCollide<Node>(node => node.r + 13))
		// Pull harder along the short side, so the network takes the shape of the screen.
		.force("x", forceX<Node>(0).strength(0.055 / Math.max(aspect, 1)))
		.force("y", forceY<Node>(0).strength(0.055 * Math.min(aspect, 1) + 0.03 * Math.max(aspect - 1, 0)))
		.stop()
	sim.tick(320)
	const reach = Math.max(1, ...nodes.map(node => Math.hypot(node.x, node.y)))
	for (const node of nodes) node.delay = 650 * Math.hypot(node.x, node.y) / reach
	return { nodes, links, sim }
}

type Props = {
	graph: ZKGraphData
	tags: string[]
	noteId: string | null
	onSelect: (id: string | null) => void
	onTag: (tag: string) => void
}

export default function ZKGraph({ graph, tags, noteId, onSelect, onTag }: Props) {
	const stageRef = useRef<HTMLDivElement>(null)
	const canvasRef = useRef<HTMLCanvasElement>(null)
	const [query, setQuery] = useState("")

	const selected = noteId ? graph.notes.findIndex(note => note.id == noteId) : -1
	const near = useMemo(() => {
		const found = new Set<number>()
		for (const [a, b] of graph.links) {
			if (a == selected) found.add(b)
			if (b == selected) found.add(a)
		}
		return [...found].sort((a, b) => graph.notes[a].title.localeCompare(graph.notes[b].title))
	}, [graph, selected])

	const matches = useMemo(() => {
		const text = query.trim().toLowerCase()
		if (!text && !tags.length) return null
		return new Set(graph.notes.flatMap((note, i) =>
			(!text || note.title.toLowerCase().includes(text)) && (!tags.length || note.tags.some(tag => tags.includes(tag))) ? [i] : []))
	}, [graph, query, tags])

	// Keep showing the last note while the panel slides away.
	const [panelNote, setPanelNote] = useState(-1)
	useEffect(() => { if (selected >= 0) setPanelNote(selected) }, [selected])
	const note = graph.notes[selected >= 0 ? selected : panelNote]

	// What the drawing loop reads; React state would be too slow at 60fps.
	const live = useRef({ selected, matches, onSelect })
	live.current = { selected, matches, onSelect }
	const camera = useRef<{ fit: (only?: Set<number> | null) => void, flyTo: (i: number) => void, zoomBy: (k: number) => void, wake: () => void }>(null)

	useEffect(() => {
		const stage = stageRef.current!, canvas = canvasRef.current!
		const ctx = canvas.getContext("2d")!
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
		let width = 0, height = 0, frame = 0, last = performance.now(), labelsDue = 0
		let view: ZoomTransform = zoomIdentity
		let hovered = -1, dragging: Node | null = null

		const resize = () => {
			const top = stage.getBoundingClientRect().top + window.scrollY
			stage.style.height = `${Math.max(440, window.innerHeight - top)}px`
			width = stage.clientWidth
			height = stage.clientHeight
			const dpr = window.devicePixelRatio || 1
			canvas.width = Math.round(width * dpr)
			canvas.height = Math.round(height * dpr)
			wake()
		}
		const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw) } }

		stage.style.height = `${Math.max(440, window.innerHeight - stage.getBoundingClientRect().top - window.scrollY)}px`
		const { nodes, links, sim } = layOut(graph, stage.clientWidth / stage.clientHeight)
		ctx.font = `12px ${FONT}`
		for (const node of nodes) node.labelWidth = ctx.measureText(shorten(node.note.title)).width
		const start = performance.now() + 80

		// ---- camera ----
		const surface = select(canvas)
		const zoomer = zoom<HTMLCanvasElement, unknown>()
			.scaleExtent([0.25, 5])
			.on("zoom", (event: D3ZoomEvent<HTMLCanvasElement, unknown>) => { view = event.transform; wake() })
		const moveTo = (target: ZoomTransform, ms: number) => {
			if (still || !ms) surface.interrupt().call(zoomer.transform, target)
			else surface.transition().duration(ms).call(zoomer.transform, target)
		}
		// Space the preview covers: the right side on wide screens, the bottom on phones.
		const covered = () => live.current.selected < 0 ? [0, 0] : width >= 640 ? [336, 0] : [0, height * 0.45]
		const fit = (only?: Set<number> | null, ms = 900, closest = 1.9) => {
			const shown = only?.size ? nodes.filter(node => only.has(node.i)) : nodes
			const xs = shown.map(node => node.x), ys = shown.map(node => node.y)
			const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
			const [right, bottom] = covered()
			const padX = Math.min(90, width * 0.16), padY = 40
			// On phones the search box spans most of the top.
			const top = width < 640 ? 70 : 0
			const k = clamp(Math.min((width - right - padX * 2) / (x1 - x0 || 1), (height - bottom - top - padY * 2) / (y1 - y0 || 1)), 0.25, closest)
			moveTo(zoomIdentity.translate((width - right) / 2, (height - bottom + top) / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2), ms)
		}
		const flyTo = (i: number, ms = 1000) => {
			fit(new Set([i, ...nodes[i].near]), ms, 1.7)
		}

		// ---- pointer ----
		const nodeAt = (px: number, py: number, slack: number) => {
			let best: Node | null = null, bestGap = slack
			for (const node of nodes) {
				const gap = Math.hypot(view.applyX(node.sx) - px, view.applyY(node.sy) - py) - node.r * view.k
				if (gap < bestGap) { best = node; bestGap = gap }
			}
			return best
		}
		const hover = (event: PointerEvent) => {
			if (event.pointerType == "touch" || dragging) return
			const found = nodeAt(event.offsetX, event.offsetY, 9)?.i ?? -1
			if (found != hovered) { hovered = found; canvas.style.cursor = found < 0 ? "grab" : "pointer"; labelsDue = 0; wake() }
		}
		const leave = () => { hovered = -1; labelsDue = 0; wake() }
		const click = (event: MouseEvent) => {
			const found = nodeAt(event.offsetX, event.offsetY, 14)
			live.current.onSelect(found && found.i != live.current.selected ? found.note.id : null)
		}
		surface.call(drag<HTMLCanvasElement, unknown, Node | undefined>()
			.container(canvas)
			.subject(event => nodeAt(event.x, event.y, event.sourceEvent.type == "touchstart" ? 14 : 9) ?? undefined)
			.on("drag", event => {
				if (!dragging) { dragging = event.subject!; canvas.style.cursor = "grabbing"; sim.alphaTarget(0.25).alpha(Math.max(sim.alpha(), 0.25)) }
				const [px, py] = view.invert([event.sourceEvent.touches?.[0]?.clientX ?? event.sourceEvent.clientX, event.sourceEvent.touches?.[0]?.clientY ?? event.sourceEvent.clientY]
					.map((value, axis) => value - canvas.getBoundingClientRect()[axis ? "top" : "left"]) as [number, number])
				Object.assign(dragging!, { fx: px, fy: py })
				wake()
			})
			.on("end", () => {
				if (!dragging) return
				dragging.fx = dragging.fy = null
				dragging = null
				canvas.style.cursor = "grab"
				sim.alphaTarget(0)
			}))
			.call(zoomer)
		canvas.addEventListener("pointermove", hover)
		canvas.addEventListener("pointerleave", leave)
		canvas.addEventListener("click", click)

		// ---- drawing ----
		const labelBox = (node: Node, side: Node["side"]): Box => {
			const x = view.applyX(node.sx), y = view.applyY(node.sy), gap = node.r * (1 + node.grow) * view.k + 5, w = node.labelWidth
			const left = side == "right" ? x + gap : side == "left" ? x - gap - w : x - w / 2
			const top = side == "below" ? y + gap : side == "above" ? y - gap - 13 : y - 6
			return [left - 4, top - 1, left + w + 4, top + 14]
		}

		/** Show as many labels as fit, most relevant first. */
		const placeLabels = (focus: number) => {
			const { selected, matches } = live.current
			const rank = (node: Node) =>
				(node.i == hovered ? 1000 : 0) + (node.i == selected ? 900 : 0) + (focus >= 0 && nodes[focus].near.has(node.i) ? 500 : 0)
				+ (matches?.has(node.i) ? 200 : 0) + node.near.size * 10 + (node.labelOn ? 5 : 0)
			const [right, bottom] = covered()
			// Start with the space taken by the search box and the zoom buttons.
			const taken: Box[] = [[0, 0, 248, 74], [0, height - 128, 60, height]]
			const dots = nodes.map((node): Box => {
				const x = view.applyX(node.sx), y = view.applyY(node.sy), r = node.r * view.k
				return [x - r, y - r, x + r, y + r]
			})
			const fits = (box: Box, node: Node, ignoreDots = false) =>
				box[0] > 4 && box[2] < width - right - 4 && box[1] > 2 && box[3] < height - bottom - 2
				&& !taken.some(other => overlaps(box, other))
				&& (ignoreDots || !dots.some((dot, i) => i != node.i && nodes[i].alpha > 0.5 && overlaps(box, dot)))
			for (const node of [...nodes].sort((a, b) => rank(b) - rank(a))) {
				// Keep the current side while it works, so labels don't hop about.
				const sides = [node.side, ...SIDES.filter(side => side != node.side)]
				const must = node.i == hovered || node.i == selected
				const wanted = must || node.alpha > 0.5
				const side = wanted ? sides.find(side => fits(labelBox(node, side), node))
					?? (node.near.size > 2 || must ? sides.find(side => fits(labelBox(node, side), node, true)) : undefined) : undefined
				node.labelOn = must || side != undefined
				if (node.labelOn) {
					node.side = side ?? "below"
					taken.push(labelBox(node, node.side))
				}
			}
		}

		function draw(now: number) {
			frame = 0
			const dt = Math.min(now - last, 64)
			last = now
			const { selected, matches } = live.current
			const focus = hovered >= 0 ? hovered : selected
			const ease = (value: number, target: number, ms: number) => still ? target : value + (target - value) * (1 - Math.exp(-dt / ms))
			if (sim.alpha() > 0.004 && (dragging || sim.alphaTarget() > 0 || sim.alpha() > sim.alphaMin())) sim.tick()

			let arriving = false
			for (const node of nodes) {
				node.born = still ? 1 : clamp((now - start - node.delay) / 750, 0, 1)
				if (node.born < 1) arriving = true
				const place = node.born < 1 ? easeOutBack(node.born) : 1
				const sway = still || node == dragging ? 0 : 1.5 * node.born
				node.sx = node.x * place + sway * Math.sin(now / 1900 + node.i * 1.7)
				node.sy = node.y * place + sway * Math.cos(now / 2300 + node.i * 2.3)
				const lit = focus >= 0 ? node.i == focus || nodes[focus].near.has(node.i) : !matches || matches.has(node.i)
				node.alpha = ease(node.alpha, lit ? 1 : FADED, 110)
				node.grow = ease(node.grow, node.i == hovered ? 0.35 : node.i == selected ? 0.25 : 0, 90)
			}
			if (now > labelsDue) { placeLabels(focus); labelsDue = now + 120 }

			const dpr = canvas.width / (width || 1)
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
			ctx.clearRect(0, 0, width, height)
			ctx.translate(view.x, view.y)
			ctx.scale(view.k, view.k)

			for (const link of links) {
				const { source: a, target: b } = link
				const active = focus >= 0 && (a.i == focus || b.i == focus)
				link.glow = ease(link.glow, active ? 1 : 0, 110)
				link.alpha = ease(link.alpha, active ? 1 : focus >= 0 ? FADED : Math.min(a.alpha, b.alpha), 110)
				// Links grow out once both ends have nearly landed.
				const drawn = clamp((Math.min(a.born, b.born) - 0.45) / 0.55, 0, 1)
				if (!drawn) continue
				ctx.globalAlpha = link.alpha
				ctx.strokeStyle = link.glow > 0.5 ? TEAL.active : TEAL.line
				ctx.lineWidth = (1.2 + link.glow * 0.9) / Math.sqrt(view.k)
				ctx.beginPath()
				ctx.moveTo(a.sx, a.sy)
				ctx.lineTo(a.sx + (b.sx - a.sx) * drawn, a.sy + (b.sy - a.sy) * drawn)
				ctx.stroke()
				// Sparks travel outwards from the note in focus.
				if (active && !still) {
					const [from, to] = a.i == focus ? [a, b] : [b, a]
					for (const offset of [0, 0.5]) {
						const t = (now / 1700 + offset + to.i * 0.13) % 1
						ctx.globalAlpha = link.glow * Math.sin(Math.PI * t)
						ctx.fillStyle = TEAL.active
						ctx.beginPath()
						ctx.arc(from.sx + (to.sx - from.sx) * t, from.sy + (to.sy - from.sy) * t, 2.4 / Math.sqrt(view.k), 0, 7)
						ctx.fill()
					}
				}
			}

			for (const node of nodes) {
				if (!node.born) continue
				const r = node.r * (1 + node.grow) * clamp(easeOutBack(node.born), 0, 1.2)
				if (node.i == selected) {
					const pulse = still ? 0.35 : (now / 1800) % 1
					ctx.globalAlpha = (1 - pulse) * 0.5
					ctx.strokeStyle = TEAL.active
					ctx.lineWidth = 2 / view.k
					ctx.beginPath()
					ctx.arc(node.sx, node.sy, r + 3 + pulse * 13, 0, 7)
					ctx.stroke()
				}
				// A white ring keeps lines from touching the dot, and hides them behind faded ones.
				ctx.globalAlpha = 1
				ctx.fillStyle = "#fff"
				ctx.beginPath()
				ctx.arc(node.sx, node.sy, r + 2, 0, 7)
				ctx.fill()
				ctx.globalAlpha = node.alpha
				ctx.fillStyle = node.fill
				ctx.strokeStyle = TEAL.ring
				ctx.lineWidth = node.i == selected ? 2.4 : 1.2
				ctx.beginPath()
				ctx.arc(node.sx, node.sy, r, 0, 7)
				ctx.fill()
				ctx.stroke()
			}

			// Labels stay one size on screen at every zoom.
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
			ctx.textAlign = "center"
			ctx.textBaseline = "top"
			ctx.lineJoin = "round"
			for (const node of nodes) {
				node.labelAlpha = ease(node.labelAlpha, node.labelOn && node.born > 0.8 ? node.alpha : 0, 130)
				if (node.labelAlpha < 0.02) continue
				const box = labelBox(node, node.side)
				const x = (box[0] + box[2]) / 2, y = box[1] + 1
				ctx.globalAlpha = node.labelAlpha
				ctx.font = `${node.i == hovered || node.i == selected ? "600 " : ""}12px ${FONT}`
				ctx.strokeStyle = "rgba(255,255,255,0.92)"
				ctx.lineWidth = 4
				const text = node.i == hovered || node.i == selected ? node.note.title : shorten(node.note.title)
				ctx.strokeText(text, x, y)
				ctx.fillStyle = TEAL.ink
				ctx.fillText(text, x, y)
			}
			ctx.globalAlpha = 1
			// With reduced motion, draw only when something changes.
			if (!still || arriving || dragging || sim.alpha() > 0.004) frame = requestAnimationFrame(draw)
		}

		camera.current = {
			fit: (only) => { labelsDue = 0; fit(only) },
			flyTo: (i) => { labelsDue = 0; flyTo(i) },
			zoomBy: (k) => { still ? surface.call(zoomer.scaleBy, k) : surface.transition().duration(300).call(zoomer.scaleBy, k) },
			wake: () => { labelsDue = 0; wake() },
		}
		resize()
		fit(null, 0)
		if (live.current.selected >= 0) flyTo(live.current.selected, 1600)
		const watcher = new ResizeObserver(() => { if (stage.clientWidth != width) { resize(); fit(live.current.matches, 0) } })
		watcher.observe(stage)
		window.addEventListener("resize", resize)
		return () => {
			cancelAnimationFrame(frame)
			frame = -1
			watcher.disconnect()
			window.removeEventListener("resize", resize)
			canvas.removeEventListener("pointermove", hover)
			canvas.removeEventListener("pointerleave", leave)
			canvas.removeEventListener("click", click)
			surface.interrupt().on(".zoom", null).on(".drag", null)
			camera.current = null
		}
	}, [graph])

	const firstRun = useRef(true)
	useEffect(() => {
		if (firstRun.current) return
		if (selected >= 0) camera.current?.flyTo(selected)
		else camera.current?.wake()
	}, [selected])
	useEffect(() => {
		if (firstRun.current) { firstRun.current = false; return }
		camera.current?.wake()
		camera.current?.fit(matches)
	}, [matches])

	useEffect(() => {
		const close = (event: KeyboardEvent) => { if (event.key == "Escape") live.current.onSelect(null) }
		window.addEventListener("keydown", close)
		return () => window.removeEventListener("keydown", close)
	}, [])

	const control = "flex h-9 w-9 cursor-pointer items-center justify-center text-teal-800 transition-colors hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700"
	return (
		<div ref={stageRef} className="relative h-[440px] w-full overflow-hidden border-t border-teal-100 bg-[radial-gradient(circle_at_center,#f0fdfa,white_72%)] font-mono">
			<canvas
				ref={canvasRef}
				role="img"
				aria-label={`Network of ${graph.notes.length} notes and ${graph.links.length} links. Use the search box here or the List view to reach every note.`}
				className="absolute inset-0 h-full w-full cursor-grab touch-none"
			/>

			<form
				className="absolute top-3 left-3 w-56"
				onSubmit={(event) => {
					event.preventDefault()
					const first = matches && [...matches][0]
					if (first != null) onSelect(graph.notes[first].id)
				}}
			>
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Find a note…"
					aria-label="Find a note"
					className="w-full rounded-lg border border-teal-200 bg-white/90 px-3 py-2 text-sm text-teal-950 shadow-sm backdrop-blur placeholder:text-teal-700/70 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
				/>
				<p aria-live="polite" className="px-1 pt-1.5 text-xs text-teal-800">
					{matches ? `${matches.size} of ${graph.notes.length} notes` : `${graph.notes.length} notes · ${graph.links.length} links`}
				</p>
			</form>

			<div className="absolute bottom-3 left-3 overflow-hidden rounded-lg border border-teal-200 bg-white/90 shadow-sm">
				<button type="button" aria-label="Zoom in" className={control} onClick={() => camera.current?.zoomBy(1.5)}>+</button>
				<button type="button" aria-label="Zoom out" className={`${control} border-y border-teal-100`} onClick={() => camera.current?.zoomBy(1 / 1.5)}>−</button>
				<button type="button" aria-label="Show everything" className={control} onClick={() => { onSelect(null); requestAnimationFrame(() => camera.current?.fit()) }}>
					<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" /></svg>
				</button>
			</div>

			<aside
				aria-label="Note preview"
				inert={selected < 0}
				className={[
					"absolute inset-x-0 bottom-0 max-h-[45%] overflow-y-auto rounded-t-2xl border border-teal-200 bg-white/95 p-5 shadow-xl backdrop-blur",
					"sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-auto sm:max-h-[calc(100%-1.5rem)] sm:w-80 sm:rounded-2xl",
					"transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
					selected < 0 ? "translate-y-full opacity-0 sm:translate-x-12 sm:translate-y-0" : "",
				].join(" ")}
			>
				{note && (
					<>
						<button type="button" aria-label="Close preview" onClick={() => onSelect(null)} className="absolute top-3 right-3 h-8 w-8 cursor-pointer rounded-full text-lg text-teal-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700">×</button>
						<h2 className="pr-8 font-semibold text-teal-950">{note.title}</h2>
						{note.tags.length > 0 && (
							<div className="flex flex-wrap gap-1.5 pt-2">
								{note.tags.map(tag => (
									<button key={tag} type="button" title={`Show notes tagged ${tag}`} onClick={() => { onSelect(null); onTag(tag) }} className="cursor-pointer rounded-full bg-teal-50 px-2.5 py-0.5 text-xs text-teal-800 hover:bg-teal-100">{tag}</button>
								))}
							</div>
						)}
						{note.excerpt && <p className="pt-3 text-sm leading-relaxed text-slate-700">{note.excerpt}</p>}
						<a href={`./zk/${note.id}.html`} className="mt-4 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm text-white transition-colors hover:bg-teal-800">Read note →</a>
						<h3 className="pt-5 pb-1 text-xs text-teal-800">{near.length ? "Connected notes" : "No connected notes yet"}</h3>
						<ul>
							{near.map(i => (
								<li key={i}><button type="button" onClick={() => onSelect(graph.notes[i].id)} className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm text-teal-950 transition-colors hover:bg-teal-50">{graph.notes[i].title}</button></li>
							))}
						</ul>
					</>
				)}
			</aside>
		</div>
	)
}
