/**
 * Runs the homepage. Without JavaScript or WebGL the box is a link to the list, and that is
 * the whole page. With them, the creature moves in and the box opens.
 *
 * Every step into the world is a step in the browser's history, so Back always works.
 */
import { startLanding } from "./landing"
import type { World, WorldData } from "./world"

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const box = $<HTMLAnchorElement>("box"), icon = $<HTMLImageElement>("icon"), idle = $<HTMLCanvasElement>("idle")
const shh = $<HTMLButtonElement>("shh"), root = $("world"), page = document.documentElement
const data: WorldData = JSON.parse($("world-data").textContent!)
const ids = new Set(data.projects.map(project => project.id))

/** `depth` is how many steps in from the plain page we are. */
type Step = { box: true, id: string | null, depth: number }
const here = (): Step | null => history.state?.box ? history.state : null
const step = (id: string | null) => history.pushState({ box: true, id, depth: (here()?.depth ?? 0) + 1 } satisfies Step, "", `#${id ?? "open"}`)

let world: World | null = null, open = false, busy = false, landing: ReturnType<typeof startLanding> | null = null

let loading: Promise<World | null> | null = null
const load = () => loading ??= import("./world").then(({ createWorld }) => createWorld(root, box, data, {
	go(id) {
		// Moving sideways from one box to another isn't a new step.
		if (here()?.id) history.replaceState({ ...here(), id }, "", `#${id}`)
		else step(id)
		sync()
	},
	back: () => history.back(),
	close: () => leave(),
	list: () => leave(() => $("list").scrollIntoView()),
})).catch(() => null)

/** Step back out to the plain page, however deep we are. */
let after: (() => void) | null = null
function leave(then?: () => void) {
	after = then ?? null
	history.go(-(here()?.depth ?? 1))
}

/** Make the page match the browser's history. */
async function sync(instant = false) {
	if (busy) return
	const want = here()
	if (want && !open) {
		busy = true
		world = await load()
		if (!world) { busy = false; history.replaceState(null, "", location.pathname); $("list").scrollIntoView(); return }
		if (!instant) await landing?.press()
		open = true
		let visited = false
		try { visited = !!localStorage.getItem("box"); localStorage.setItem("box", "1") } catch {}
		scrollTo(0, 0)
		page.classList.add("boxed")
		for (const element of document.querySelectorAll<HTMLElement>("body > :not(#world)")) element.inert = true
		world.open({ instant, quick: visited })
		busy = false
	}
	if (want && open) world!.look(want.id)
	if (!want && open) {
		busy = true
		world!.look(null)
		page.classList.add("closing")
		scrollTo(0, 0)
		await world!.close()
		open = false
		page.classList.remove("boxed", "closing")
		for (const element of document.querySelectorAll<HTMLElement>("body > :not(#world)")) element.inert = false
		landing?.restart()
		busy = false
		if (after) { after(); after = null } else box.focus({ preventScroll: true })
	}
	// If Back or Forward was pressed while something was moving, catch up.
	if (!!here() != open) sync()
}

box.addEventListener("click", event => {
	if (event.metaKey || event.ctrlKey || event.shiftKey || !("WebGL2RenderingContext" in window)) return
	event.preventDefault()
	if (open || busy) return
	step(null)
	sync()
})
box.addEventListener("keydown", event => { if (event.key == " ") { event.preventDefault(); box.click() } })
addEventListener("popstate", () => { if (!follow()) sync() })

async function begin() {
	await icon.decode().catch(() => {})
	if (!icon.naturalWidth) return
	landing = startLanding(idle, icon)
	idle.hidden = false
	icon.style.visibility = "hidden"
	box.setAttribute("role", "button")
	box.setAttribute("aria-label", "Open the box")
	if (!matchMedia("(prefers-reduced-motion: reduce)").matches) shh.hidden = false
	shh.addEventListener("click", () => {
		const asleep = shh.getAttribute("aria-pressed") != "true"
		shh.setAttribute("aria-pressed", String(asleep))
		landing!.sleep(asleep)
	})
	// Fetch the world once someone looks interested, or when there's nothing better to do.
	box.addEventListener("pointerenter", load, { once: true })
	const quiet = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 1500))
	quiet(() => load(), { timeout: 4000 })
}

// Arriving at jcpd.xyz/#sig goes straight there. Coming back to it does too.
function follow() {
	const wanted = location.hash.slice(1)
	if (here() || (wanted != "open" && !ids.has(wanted))) return false
	history.replaceState(null, "", location.pathname + location.search)
	step(null)
	if (wanted != "open") step(wanted)
	sync(true)
	return true
}
if (here()) sync(true)
else follow()
begin()
