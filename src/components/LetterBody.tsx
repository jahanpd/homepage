import { useState, useEffect, useRef } from "react";
import { openDB } from 'idb';

// Map each to a robust CSS font-family stack
export const FONT_STACKS: Record<string, string> = {
  // Sans
  'Inter': "'Inter','Segoe UI',Arial,system-ui,sans-serif",
  'Open Sans': "'Open Sans','Segoe UI',Arial,sans-serif",
  'Lato': "'Lato','Segoe UI',Arial,sans-serif",
  'Poppins': "'Poppins','Segoe UI',Arial,sans-serif",
  'Roboto': "'Roboto','Segoe UI',Arial,sans-serif",
  'Source Sans 3': "'Source Sans 3','Segoe UI',Arial,sans-serif",
  'Nunito': "'Nunito','Segoe UI',Arial,sans-serif",
  'Work Sans': "'Work Sans','Segoe UI',Arial,sans-serif",
  'DM Sans': "'DM Sans','Segoe UI',Arial,sans-serif",
  'Manrope': "'Manrope','Segoe UI',Arial,sans-serif",
  'Outfit': "'Outfit','Segoe UI',Arial,sans-serif",

  // Serif
  'Merriweather': "'Merriweather',Georgia,'Times New Roman',serif",
  'Source Serif 4': "'Source Serif 4',Georgia,'Times New Roman',serif",
  'EB Garamond': "'EB Garamond','Garamond',Georgia,serif",
  'Playfair Display': "'Playfair Display',Georgia,serif",
  'Libre Baskerville': "'Libre Baskerville','Baskerville',Georgia,serif",
  'Crimson Text': "'Crimson Text',Georgia,serif",
  'Cormorant Garamond': "'Cormorant Garamond','Garamond',Georgia,serif",
  'Lora': "'Lora',Georgia,serif",
  'Noto Serif': "'Noto Serif',Georgia,serif",

  // Mono
  'IBM Plex Mono': "'IBM Plex Mono','SFMono-Regular',Consolas,Menlo,Monaco,monospace",
  'Source Code Pro': "'Source Code Pro','SFMono-Regular',Consolas,Menlo,Monaco,monospace",
  'Fira Code': "'Fira Code','SFMono-Regular',Consolas,Menlo,Monaco,monospace",
  'JetBrains Mono': "'JetBrains Mono','SFMono-Regular',Consolas,Menlo,Monaco,monospace",
  'Inconsolata': "'Inconsolata','SFMono-Regular',Consolas,Menlo,Monaco,monospace",
};


const BASE_LETTER : Letter = {
		id: "letter",
		timestamp: 100,
		myName: "My Name",
		myPosition: "My Position",
		myEmail: "My Email",
		myAddress: "My address",
		toName: "To an HR person",
		toPosition: "Their position",
		toOrganisation: "The org",
		toAddress: "Address",
		purpose: "RE: the purpose",
		body: "Enter your cover letter here",
		signoff: "Sincerely,",
		myFinalName: "My name again",
}

// First free name in the series "letter", "letter 2", "letter 3"...
function freeName(taken: string[]) {
	if (!taken.includes(BASE_LETTER.id)) return BASE_LETTER.id
	let n = 2
	while (taken.includes(`${BASE_LETTER.id} ${n}`)) n++
	return `${BASE_LETTER.id} ${n}`
}

export default function LetterBody() {

	const [letter, setLetter] = useState<Letter>(BASE_LETTER)
	const [letters, setLetters] = useState<string[]>([])
	const [selected, setSelected] = useState<string>("")
	// The name being typed. Only applied on blur/Enter, so typing through
	// another letter's name can't overwrite it.
	const [name, setName] = useState<string>(BASE_LETTER.id)
	const [error, setError] = useState<string>("")
	const [ready, setReady] = useState<boolean>(false)
	const [font, setFont] = useState<string>('Outfit')

	const open = (next: Letter, isSaved: boolean) => {
		setLetter(next)
		setName(next.id)
		setSelected(isSaved ? next.id : "")
		setError("")
	}

	const refreshLetters = async () => {
		const keys = (await getLetterKeys()).map(k => k.toString())
		setLetters(keys)
		return keys
	}

	const run = (work: Promise<unknown>) => {
		work.catch((err) => {
			console.error(err)
			setError("Couldn't save to this browser's storage.")
		})
	}

	// Rename, open and new run one at a time: leaving the name box by clicking
	// NEW LETTER triggers a rename and a new letter together.
	const queue = useRef<Promise<unknown>>(Promise.resolve())
	const enqueue = (work: () => Promise<unknown>) => {
		const next = queue.current.then(work)
		queue.current = next.catch(() => {})
		run(next)
	}

	// Start on a blank letter whose name isn't already taken by a saved one.
	useEffect(() => {
		run(refreshLetters().then((keys) => {
			open({...BASE_LETTER, id: freeName(keys)}, false)
			setReady(true)
		}))
	}, [])

	const editLetter = (part: string, value: string) => {
		const next = {...letter, [part]: value}
		setLetter(next)
		setSelected(next.id)
		run(saveLetter(next).then(refreshLetters))
	}

	const renameLetter = async () => {
		const id = name.trim()
		if (id == letter.id) { setName(id); setError(""); return }
		if (!id) { setName(letter.id); return }
		if ((await getLetterKeys()).includes(id)) {
			setError(`There is already a letter called "${id}".`)
			setName(letter.id)
			return
		}
		await moveLetter(letter.id, {...letter, id})
		open({...letter, id}, true)
		await refreshLetters()
	}

	const changeLetter = async (id: string) => {
		const saved = id ? await getLetter(id) : undefined
		if (saved) open(saved, true)
	}

	const newLetter = async () => {
		const next = {...BASE_LETTER, id: freeName(await refreshLetters()), timestamp: Date.now()}
		await saveLetter(next)
		open(next, true)
		await refreshLetters()
	}

  return (
    <div 
		className={`flex w-full flex-col gap-1`}
		style={{fontFamily: FONT_STACKS[font]}}
		>
		  <div className="w-full flex flex-row print:hidden">
					<select
						id="letter-select"
						value={selected}
						disabled={!ready}
						aria-label="Choose a letter"
						onChange={(e) => { const id = e.target.value; enqueue(() => changeLetter(id)) }}
						className="w-full rounded-lg border border-gray-300 bg-white p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 print:hidden"
					>
						<option value="">— Select a Letter —</option>
						{letters.map((f) => (
							<option key={f} value={f}>
								{f}
							</option>
						))}
					</select>
					<input
						placeholder="letter name"
						aria-label="Letter name"
						disabled={!ready}
						className="p-2 mx-2 border rounded-lg w-full print:hidden"
						value={name}
						onChange={(el) => setName(el.target.value)}
						onBlur={() => enqueue(renameLetter)}
						onKeyDown={(el) => { if (el.key == "Enter") el.currentTarget.blur() }}
						/>
					<button 
						className={`p-4 bg-green-200 hover:bg-green-400 font-mono print:hidden rounded-lg w-full`} 
						disabled={!ready}
						onClick={() => enqueue(newLetter)}>
						NEW LETTER
					</button>
			</div>
			{error && <p role="alert" className="p-2 text-sm text-red-600 print:hidden">{error}</p>}
			<select
			  id="font-select"
        value={font}
        onChange={(e) => setFont(e.target.value)}
        className="w-full rounded-lg border border-gray-300 bg-white p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 print:hidden"
        aria-label="Choose a font"
      >
        {Object.keys(FONT_STACKS).map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
		  <div className={`flex flex-col h-48 font-[${FONT_STACKS[font]}] justify-end items-end p-4`}>
					<input readOnly={!ready} onChange={(el) => editLetter("myName", el.target.value)} className="w-full text-right" value={letter.myName} />  
					<input readOnly={!ready} onChange={(el) => editLetter("myPosition", el.target.value)} className="w-full text-right" value={letter.myPosition} />  
					<input readOnly={!ready} onChange={(el) => editLetter("myEmail", el.target.value)} className="w-full text-right" value={letter.myEmail} />  
					<input readOnly={!ready} onChange={(el) => editLetter("myAddress", el.target.value)} className="w-full text-right" value={letter.myAddress} />  
			</div>
		  <div 
			  className={`flex flex-col h-48 font-[${FONT_STACKS[font]}] justify-end items-start p-4`}
				>
					<input readOnly={!ready} onChange={(el) => editLetter("toName", el.target.value)} className="w-full" value={letter.toName} />  
					<input readOnly={!ready} onChange={(el) => editLetter("toPosition", el.target.value)} className="w-full" value={letter.toPosition} />  
					<input readOnly={!ready} onChange={(el) => editLetter("toOrganisation", el.target.value)} className="w-full" value={letter.toOrganisation} />  
					<input readOnly={!ready} onChange={(el) => editLetter("toAddress", el.target.value)} className="w-full" value={letter.toAddress} />  
					<input readOnly={!ready} onChange={(el) => editLetter("purpose", el.target.value)} className="mt-2 w-full" value={letter.purpose} />  
			</div>

      <textarea
		    rows={1}
				readOnly={!ready}
        onChange={(el) => {editLetter("body", el.target.value)}}
				value={letter.body}
        className={[
          // box
          "w-full p-4 mb-4 h-auto",
					"resize-none [field-sizing:content]",
					`font-[${FONT_STACKS[font]}]`
        ].join(" ")}
      /> 

		  <div 
			  className={`flex flex-col h-48 font-[${FONT_STACKS[font]}] justify-end items-start px-4`}
				>
					<input readOnly={!ready} onChange={(el) => editLetter("signoff", el.target.value)} className="pb-20 w-full" value={letter.signoff} />  
					<input readOnly={!ready} onChange={(el) => editLetter("myFinalName", el.target.value)} className="mb-20 w-full" value={letter.myFinalName} />  
			</div>

    </div>
  );
}


let dbPromise: ReturnType<typeof openDB> | undefined

// One shared connection, so saves are applied in the order they were made.
function getDB() {
	dbPromise ??= openDB('keyval-store', 1, {
			upgrade(db) {
				db.createObjectStore('keyval');
			},
	});
	return dbPromise
}


type Letter = {
		id: string,
		timestamp: number
		myName: string
		myPosition: string
		myEmail: string
		myAddress: string
		toName: string
		toPosition: string
		toOrganisation: string
		toAddress: string
		purpose: string
		body: string
		signoff: string
		myFinalName: string
}

async function saveLetter(letter: Letter) {
		const db = await getDB()
		await db.put('keyval', letter, letter.id);
}

async function getLetter(id: string) {
		const db = await getDB()
		return await db.get('keyval', id);
}

// Save under the new id and drop the old one, together. `add` fails rather
// than overwriting if the new id is taken.
async function moveLetter(oldId: string, letter: Letter) {
		const db = await getDB()
		const tx = db.transaction('keyval', 'readwrite')
		await Promise.all([tx.store.add(letter, letter.id), tx.store.delete(oldId), tx.done])
}

async function getLetterKeys() {
		const db = await getDB()
		return await db.getAllKeys('keyval');
}
