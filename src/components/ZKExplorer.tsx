import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import Select from 'react-select';
import type { ZKGraphData } from '../lib/zkGraph';

// The drawing code is loaded after the page, and not at all if you go straight to the list.
const ZKGraph = lazy(() => import('./ZKGraph'));

type View = "network" | "list"

// The view lives in the address: nothing or #network for the network, #network/<note id>, or #list.
function readHash(): { view: View, noteId: string | null } {
	const [view, noteId] = decodeURIComponent(window.location.hash.slice(1)).split("/");
	return view == "list" ? { view, noteId: null } : { view: "network", noteId: (view == "network" && noteId) || null };
}

export default function ZKExplorer({ graph }: { graph: ZKGraphData }) {
	const [view, setView] = useState<View>("network")
	// False in the built page, which can't know which view the address asks for.
	const [ready, setReady] = useState(false)
	const [noteId, setNoteId] = useState<string | null>(null)
	const [tags, setTags] = useState<string[]>([])

	useEffect(() => {
		const sync = () => {
			const next = readHash()
			setView(next.view)
			setNoteId(next.noteId)
		}
		sync()
		setReady(true)
		window.addEventListener("hashchange", sync)
		return () => window.removeEventListener("hashchange", sync)
	}, [])

	const show = (nextView: View, nextNote: string | null = null) => {
		setView(nextView)
		setNoteId(nextNote)
		const hash = nextView == "list" ? "#list" : nextNote ? `#network/${nextNote}` : ""
		window.history.replaceState(null, "", window.location.pathname + hash)
	}

	const options = useMemo(
		() => [...new Set(graph.notes.flatMap(note => note.tags))].map(tag => ({ value: tag, label: tag })),
		[graph]
	)
	const notes = graph.notes.filter(note => tags.length == 0 || note.tags.some(tag => tags.includes(tag)))

	const list = (
		<ul className="mx-auto max-w-xl list-disc px-12 pt-1 pb-6">
			{notes.map(note => (
				<li key={note.id}><a className="hover:text-teal-700" href={`./zk/${note.id}.html`}>{note.title}</a></li>
			))}
		</ul>
	)
	const loading = <p className="p-8 text-center font-mono text-sm text-teal-800">Loading…</p>

	return (
		<div className="w-full">
			<div className="mx-auto w-full max-w-xl px-4 pt-4 pb-3">
				<div role="group" aria-label="View" className="relative mb-3 grid grid-cols-2 rounded-lg bg-teal-50 p-1 font-mono text-sm">
					<span
						aria-hidden="true"
						className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-md bg-teal-600 shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none ${view == "list" ? "translate-x-full" : ""}`}
					/>
					{/* Links, so they work even if clicked before the page has finished loading. */}
					{(["network", "list"] as View[]).map(name => (
						<a
							key={name}
							href={`#${name}`}
							aria-current={view == name ? "true" : undefined}
							onClick={(event) => { event.preventDefault(); if (view != name) show(name) }}
							className={`relative rounded-md py-1.5 text-center transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${view == name ? "text-white" : "text-teal-800 hover:text-teal-950"}`}
						>
							{name == "list" ? "List" : "Network"}
						</a>
					))}
				</div>
				<Select
					instanceId="zk-tags"
					aria-label="Filter by tag"
					options={options}
					value={tags.map(tag => ({ value: tag, label: tag }))}
					onChange={(chosen) => setTags(chosen.map(option => option.value))}
					isMulti
					placeholder="Select Tag(s)..."
					styles={{ menu: (base) => ({ ...base, zIndex: 30 }) }}
					theme={(theme) => ({ ...theme, colors: { ...theme.colors, primary: "#14b8a6", primary50: "#99f6e4", primary25: "#f0fdfa", neutral10: "#ccfbf1" } })}
				/>
			</div>
			{!ready ? (
				<>
					{loading}
					<noscript>{list}</noscript>
				</>
			) : view == "list" ? list : (
				<Suspense fallback={loading}>
					<ZKGraph graph={graph} tags={tags} noteId={noteId} onSelect={(id) => show("network", id)} onTag={(tag) => setTags([tag])} />
				</Suspense>
			)}
		</div>
	)
}
