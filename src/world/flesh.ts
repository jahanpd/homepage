/** The creature's colours, from deepest shade to brightest light. Shared by the icon it hides in and the world. */
export const FLESH = {
	skin: ["#240818", "#6e1c10", "#bd400c", "#ea6a10", "#ff9a34"],
	tip: ["#3a1210", "#93420e", "#d67a18", "#f8b342", "#ffd97c"],
	steel: ["#0d0830", "#333a5c", "#7480a4", "#b4c1d8", "#f2f6ff"],
	white: ["#12082e", "#4a2434", "#9c6148", "#dfa878", "#ffe9c8"],
	iris: ["#1a0820", "#7a2a0c", "#d8740f", "#ffb63c", "#ffe596"],
	pupil: ["#06021c", "#06021c", "#0d0730", "#1c134f", "#1c134f"],
}
export type Flesh = keyof typeof FLESH
