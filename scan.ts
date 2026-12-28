// Pure text helpers: the GitHub pull request links in a text, and a link's parts. No Pi Roam imports, so the tests run
// them alone.

/** A pull request as a link names it. `key` is `owner/repo#number` in lower case: one per pull request. */
export type FoundPr = {
	readonly key: string;
	readonly url: string;
	readonly owner: string;
	readonly repo: string;
	readonly number: number;
};

const PR = /https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)/g;

/** A pull request's key: one per pull request, whatever the link's case. */
export function keyOf(owner: string, repo: string, number: number): string {
	return `${owner}/${repo}#${number}`.toLowerCase();
}

/** A pull request's address, without what a link had after its number (`/files`, `#discussion...`). */
export function urlOf(owner: string, repo: string, number: number): string {
	return `https://github.com/${owner}/${repo}/pull/${number}`;
}

/** Every distinct pull request `text` links to, in the order of their first link. Only whole links count. */
export function findPullRequests(text: string): FoundPr[] {
	const found = new Map<string, FoundPr>();
	for (const match of text.matchAll(PR)) {
		const [, owner, repo, digits] = match;
		if (owner === undefined || repo === undefined || digits === undefined) continue;
		const number = Number(digits);
		if (!Number.isSafeInteger(number) || number <= 0) continue;
		const key = keyOf(owner, repo, number);
		if (!found.has(key)) found.set(key, { key, url: urlOf(owner, repo, number), owner, repo, number });
	}
	return [...found.values()];
}

/** Whether a tool call's arguments run `gh pr create`: its output's link is a pull request the session made. */
export function createsPullRequest(argumentsText: string): boolean {
	return /\bgh\s+pr\s+create\b/.test(argumentsText);
}

/** What `gh pr view --json title,state,isDraft` printed, read; `undefined` when it is something else. */
export function parseView(stdout: string): { title: string; state: PrState; draft: boolean } | undefined {
	try {
		const value = JSON.parse(stdout) as { title?: unknown; state?: unknown; isDraft?: unknown };
		if (typeof value.title !== "string") return undefined;
		const state = value.state === "MERGED" || value.state === "CLOSED" ? value.state : value.state === "OPEN" ? "OPEN" : undefined;
		if (state === undefined) return undefined;
		return { title: value.title, state, draft: value.isDraft === true };
	} catch {
		return undefined;
	}
}

/** A pull request's state as GitHub names it. */
export type PrState = "OPEN" | "MERGED" | "CLOSED";

/** Whether `gh`'s error says GitHub has no such pull request (an example or made-up link), not that it couldn't ask. */
export function saysMissing(error: string): boolean {
	return /could not resolve to a|not found|404/i.test(error);
}

/** What is known of a pull request's state, for deciding when to ask again. */
export type Known = {
	readonly state: string;
	readonly missing: boolean;
	readonly error: string;
	readonly at: number;
};

/** How long what GitHub said of a pull request is taken as it stands. */
export const FRESH_MS = { open: 3 * 60_000, settled: 6 * 60 * 60_000, error: 5 * 60_000 };

/**
 * Whether to ask GitHub about a pull request now: at once when nothing is known, never again once GitHub said there is
 * none, an open one every few minutes, a merged or closed one a few times a day (it can be opened again), and a
 * failed ask after a pause.
 */
export function isDue(known: Known | undefined, now: number): boolean {
	if (known === undefined) return true;
	if (known.missing) return false;
	const age = now - known.at;
	if (known.error !== "") return age > FRESH_MS.error;
	return age > (known.state === "OPEN" ? FRESH_MS.open : FRESH_MS.settled);
}
