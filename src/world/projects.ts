/**
 * Everything the homepage shows, both as the plain list and as boxes in the world.
 * To add a project, add an entry here. Order is the order people meet them in.
 */
export type Project = {
	id: string
	name: string
	/** One or two short, true sentences. */
	text: string
	href?: string
	link?: string
	/** Main colour, pale colour, accent. */
	colors: [string, string, string]
	/** Bigger box, nearer home, and first in the list. */
	big?: boolean
	/** Lives in a drawer of this project's box. */
	parent?: string
	/** What happens when you open it. Leave out for a simple lid. */
	toy?: "heavy" | "drawers" | "chest" | "artery" | "beads" | "sheet" | "papers" | "beds"
}

export function getProjects({ notes, papers }: { notes: number, papers: number }): Project[] {
	return [
		{
			id: "sig", name: "Barwon Ressies", big: true, toy: "heavy",
			text: "A surgical interest group. Residents, interns and students in Barwon, learning surgery together. It's easier that way.",
			href: "https://sig.jcpd.xyz", link: "Go to the group",
			colors: ["#7c1d2f", "#f6eee4", "#f0c75e"],
		},
		{
			id: "teaching", name: "Surgical Teaching Hub", big: true, toy: "drawers",
			text: "Surgery, taught one case at a time. History, examination, management, in that order.",
			href: "https://teaching.jcpd.xyz", link: "Open a lesson",
			colors: ["#0f766e", "#f5f4f0", "#5eead4"],
		},
		{
			id: "jcpd-ai", name: "JCPD.AI", big: true, toy: "chest",
			text: "My company. It makes software for clinicians and a board book about forceps.",
			colors: ["#f36c19", "#fff6e6", "#1c134f"],
		},
		{
			id: "broomhilda", name: "Broomhilda", parent: "jcpd-ai",
			text: "AI tools for clinicians. It runs on your own machine, and the notes stay there.",
			href: "https://broomhilda.xyz", link: "Meet Broomhilda",
			colors: ["#ff6a00", "#fbf6ec", "#2f8f6b"],
		},
		{
			id: "debakey", name: "Where's My DeBakey?", parent: "jcpd-ai",
			text: "A 12-page board book for people who work in theatre, and the small people waiting for them at home.",
			href: "https://debakey.jcpd.xyz", link: "Look inside",
			colors: ["#ffc95c", "#ffe08a", "#132c47"],
		},
		{
			id: "tcar", name: "TCAR flow", toy: "artery",
			text: "Stenting a carotid artery can shake debris loose. So first you make the blood run backwards.",
			href: "https://tcar.jcpd.xyz", link: "Try the simulation",
			colors: ["#14161c", "#8fb4d8", "#e5484d"],
		},
		{
			id: "notes", name: "Notes", toy: "beads",
			text: `${notes} notes, linked. Pull one and others come with it.`,
			href: "/zkmap.html#network", link: "Explore the network",
			colors: ["#14b8a6", "#f0fdfa", "#0f766e"],
		},
		{
			id: "essays", name: "Essays", toy: "sheet",
			text: "Things I think, at more length.",
			href: "/blogmap.html", link: "Read them",
			colors: ["#1c134f", "#fffdf7", "#f36c19"],
		},
		{
			id: "cv", name: "C.V.", toy: "papers",
			text: `${papers} publications, a PhD and a surgical job, all in order.`,
			href: "/cv.html", link: "Read the C.V.",
			colors: ["#475569", "#ffffff", "#ffc94a"],
		},
		{
			id: "iculos", name: "ICU length of stay", toy: "beds",
			text: "Comparing how long patients stay in intensive care units, and how efficiently those units run.",
			href: "https://iculos.jcpd.xyz", link: "See the dashboard",
			colors: ["#4f6bd8", "#eef1fb", "#ff6b6b"],
		},
	]
}
