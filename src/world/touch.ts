/**
 * Works out what fingers are doing, and nothing about what it means.
 * One finger is a touch: it begins, moves, and ends as a tap or a drag. Two are a pinch.
 * When a pinch ends with a finger still down, that finger has to move again before it counts.
 */
import type { Flat } from "./gl"

export type Finger = Flat & {
	id: number
	/** Where and when it went down, in pixels and milliseconds. */
	from: Flat, since: number
	/** The furthest it has been from there. */
	moved: number
	on: Element
	trail: (Flat & { at: number })[]
}
type Listener = {
	begin(finger: Finger): void
	move(finger: Finger): void
	/** `speed` is in pixels a second. */
	end(finger: Finger, tap: boolean, speed: Flat): void
	/** It turned into something else. `quick` if it had only just landed, so it probably never meant anything. */
	cancel(finger: Finger, quick: boolean): void
	/** `ratio` is how much further apart the fingers are than when the pinch began. */
	pinch(middle: Flat, ratio: number, first: boolean): void
	pinched(speed: Flat): void
}

/** Thumbs wobble. Less than this, and quicker than this, is still a tap. */
const TAP_SLOP = 14, TAP_TIME = 550
const PINCH_SLOP = 10, AGAIN = 12

/** How fast it was going just before it left, ignoring the last moment, when fingertips roll. */
function speedOf(trail: Finger["trail"]): Flat {
	const now = performance.now(), recent = trail.filter(({ at }) => now - at < 100 && now - at > 12)
	const a = recent[0], b = recent.at(-1)
	if (!a || !b || b.at - a.at < 8) return { x: 0, y: 0 }
	return { x: (b.x - a.x) / (b.at - a.at) * 1000, y: (b.y - a.y) / (b.at - a.at) * 1000 }
}
const mark = (trail: Finger["trail"], { x, y }: Flat) => { trail.push({ x, y, at: performance.now() }); if (trail.length > 24) trail.shift() }

export function createTouch(on: Listener) {
	const fingers = new Map<number, Finger>()
	let current: Finger | null = null, pinching = false, apart = 1, start: Flat = { x: 0, y: 0 }, trail: Finger["trail"] = []
	const pair = () => {
		const [a, b] = [...fingers.values()]
		return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, span: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) }
	}
	const restart = (finger: Finger) => Object.assign(finger, { from: { x: finger.x, y: finger.y }, since: performance.now(), moved: 0, trail: [] })

	return {
		/** The one finger that's touching something, if there is one. */
		get finger() { return current },
		get count() { return fingers.size },
		/** `later` notices the finger without acting on it yet. */
		down(event: PointerEvent, later = false) {
			if (fingers.size > 1) return
			const at = { x: event.clientX, y: event.clientY }
			const finger: Finger = { ...at, id: event.pointerId, from: at, since: performance.now(), moved: 0, on: event.target as Element, trail: [] }
			mark(finger.trail, at)
			fingers.set(finger.id, finger)
			if (fingers.size == 2) {
				if (current) on.cancel(current, performance.now() - current.since < 150)
				current = null
				const { middle, span } = pair()
				start = middle; apart = span; pinching = false
			} else if (!later) { current = finger; on.begin(finger) }
		},
		move(event: PointerEvent, later = false) {
			const finger = fingers.get(event.pointerId)
			if (!finger) return
			finger.x = event.clientX; finger.y = event.clientY
			finger.moved = Math.max(finger.moved, Math.hypot(finger.x - finger.from.x, finger.y - finger.from.y))
			mark(finger.trail, finger)
			if (later) return
			if (fingers.size == 2) {
				const { middle, span } = pair()
				if (!pinching) {
					if (Math.abs(span - apart) < PINCH_SLOP && Math.hypot(middle.x - start.x, middle.y - start.y) < PINCH_SLOP) return
					pinching = true; apart = span; trail = []
					on.pinch(middle, 1, true)
				}
				mark(trail, middle)
				on.pinch(middle, span / apart, false)
			} else if (current) on.move(finger)
			else if (finger.moved > AGAIN) { restart(finger); finger.moved = TAP_SLOP + 1; current = finger; on.begin(finger) }
		},
		up(event: PointerEvent) {
			const finger = fingers.get(event.pointerId)
			if (!finger) return
			const two = fingers.size == 2
			fingers.delete(finger.id)
			if (two) {
				if (pinching) on.pinched(speedOf(trail))
				pinching = false
				fingers.forEach(restart)
			} else if (current) {
				current = null
				if (event.type == "pointercancel") on.cancel(finger, false)
				else on.end(finger, finger.moved <= TAP_SLOP && performance.now() - finger.since < TAP_TIME, speedOf(finger.trail))
			}
		},
		clear() { fingers.clear(); current = null; pinching = false },
	}
}

/** Pulling past a limit gives less and less, up to `most`. The same curve as scrolling past the end on an iPhone. */
export const stretch = (past: number, most: number) => Math.sign(past) * (1 - 1 / (Math.abs(past) * 0.55 / most + 1)) * most
