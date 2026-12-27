import Cite from 'citation-js';
import * as fs from "fs"

// Papers whose public record is too broken to format automatically.
const MANUAL: Record<string, string> = {
	"https://doi.org/10.5055/jom.2021.0635": "Campbell, R. et al. (2021) “Perioperative gabapentinoid use lowers short-term opioid consumption following lower limb arthroplasty: Systematic review and meta-analysis,” Journal of Opioid Management, 17(3), pp. 251–272. doi:10.5055/jom.2021.0635.\n",
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Citations we already have are reused. To refresh one, delete it from the JSON.
const FILES = ["./src/assetts/my_citations.json", "./src/assetts/other_citations.json"]
const saved: string[] = FILES.flatMap(file => JSON.parse(fs.readFileSync(file, "utf8")));

const getCitation = async (doi: string): Promise<string> => {
	const id = doi.replace("https://doi.org/", "doi:").toLowerCase();
	const known = MANUAL[doi] ?? saved.find(text => text.trim().toLowerCase().endsWith(`${id}.`));
	if (known) return known
	// The DOI service turns away frequent requests, so wait and try again.
	for (let attempt = 1; attempt <= 5; attempt++) {
		const response = await fetch(doi, { headers: { Accept: "application/x-bibtex" } });
		const bibtex = await response.text();
		if (response.ok && bibtex.trim().startsWith("@")) {
			const text: string = new Cite(bibtex).format('bibliography', {format: 'text', template: 'harvard1', lang: 'en-US'});
			if (text.trim()) return text
				.replace("Available at: https://doi.org/", "doi:")
				// The style assumes a journal article without a volume is a preprint.
				.replace(" [Preprint]", " (online ahead of print)")
		}
		await delay(attempt * 1500);
	}
	throw new Error(`Couldn't get a citation for ${doi}`)
};

const processArray = async (array: string[]) => {
	const citations: string[] = [];
	for (const item of array) {
		const data = await getCitation(item);
		console.log(data)
		citations.push(data);
	}
	return citations
};

const format_pubs = async () => {
		const my_publications = ["https://doi.org/10.1016/j.lanogw.2025.100005", "https://doi.org/10.1162/isal_a_00737", "https://doi.org/10.48550/arXiv.2211.07059", "https://doi.org/10.1371/journal.pone.0289930","https://doi.org/10.3389/fcvm.2023.1211600","https://doi.org/10.1111/jocs.16842","https://doi.org/10.1053/j.semtcvs.2020.09.028","https://doi.org/10.1016/j.hlc.2016.04.016"];
		const other_publications = "https://doi.org/10.1177/0310057x261513147,https://doi.org/10.1155/jocs/2799748,https://doi.org/10.1002/14651858.cd014901.pub2,https://doi.org/10.1038/s41598-025-27328-8,https://doi.org/10.1016/j.xjon.2025.11.021,https://doi.org/10.1111/aas.14406,https://doi.org/10.1177/02676591231221715,https://doi.org/10.1053/j.jvca.2023.11.044,https://doi.org/10.1213/ane.0000000000006624,https://doi.org/10.1053/j.jvca.2022.12.009,https://doi.org/10.1053/j.jvca.2022.11.015,https://doi.org/10.1016/j.hlc.2022.11.007,https://doi.org/10.1016/j.athoracsur.2023.02.054,https://doi.org/10.1111/ans.18595,https://doi.org/10.1371/journal.pone.0276509,https://doi.org/10.1007/s11748-022-01888-2,https://doi.org/10.3389/ti.2022.10362,https://doi.org/10.6002/ect.2021.0386,https://doi.org/10.1053/j.jvca.2021.07.001,https://doi.org/10.1186/s13019-022-01870-2,https://doi.org/10.1111/aas.14170,https://doi.org/10.1016/j.hlc.2021.05.101,https://doi.org/10.1097/txd.0000000000001261,https://doi.org/10.1111/aos.14955,https://doi.org/10.1016/j.surge.2020.02.007,https://doi.org/10.5055/jom.2021.0635,https://doi.org/10.1111/ans.16615,https://doi.org/10.1111/ans.16898,https://doi.org/10.1016/j.jvs.2020.03.039,https://doi.org/10.1177/1538574420951315,https://doi.org/10.1016/j.hlc.2019.11.021,https://doi.org/10.2217/imt-2017-0183,https://doi.org/10.1093/annonc/mdx478,https://doi.org/10.1177/1747493018806167,https://doi.org/10.1136/esmoopen-2017-000200,https://doi.org/10.1093/annonc/mdx305,https://doi.org/10.1016/j.prrv.2016.10.005,https://doi.org/10.1002/14651858.cd005599.pub5,https://doi.org/10.1186/1471-2466-14-183".split(',');
		let citations = await processArray(my_publications);
		let citations2 = await processArray(other_publications);

		fs.writeFileSync(FILES[0], JSON.stringify(citations))
		fs.writeFileSync(FILES[1], JSON.stringify(citations2))
}

format_pubs().then((res) => console.log("saved citations formatted"))
