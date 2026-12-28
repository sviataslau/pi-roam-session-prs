// The pull requests as the page shows them. A session's worker tells the server which pull requests its agent made or
// mentioned (`PrsReport`); the server keeps them, asks GitHub for each one's title and state, and the owners' pages
// read the lot (`PrsBoard`). So showing them never starts a session's worker, and a session that isn't running keeps
// its list.

import { arr, bool, int, method, num, obj, Server, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { prsPlugin } from "./plugin.ts";

/** A pull request as a worker names it: its link's parts. */
export const SeenPr = obj({ key: str(), url: str(), owner: str(), repo: str(), number: int() });

/** A pull request as a worker names it (see `SeenPr`). */
export type SeenPr = Static<typeof SeenPr>;

/**
 * A session's pull request with what GitHub says of it: `state` is `OPEN`, `MERGED`, `CLOSED`, or `""` while GitHub
 * wasn't asked yet or couldn't be (`failed`). `first` and `last` are when the session first and last named it.
 */
export const PrRow = obj({
	session: SessionId,
	key: str(),
	url: str(),
	owner: str(),
	repo: str(),
	number: int(),
	first: num(),
	last: num(),
	title: str(),
	state: str(),
	draft: bool(),
	failed: bool(),
});

/** A session's pull request as the page shows it (see `PrRow`). */
export type PrRow = Static<typeof PrRow>;

/**
 * Where a session's worker tells the pull requests its agent just made or mentioned (`prs`), and those it found in the
 * conversation's earlier messages (`earlier`: added where unknown, never shown again once a person hid them). Nothing
 * is ever taken back.
 */
export const PrsReport = prsPlugin.remote("report", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: { report: method(obj({ prs: arr(SeenPr), earlier: arr(SeenPr) })) },
});

/** Every session's pull requests, for the owners' pages, and the one thing a person does with one. */
export const PrsBoard = prsPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { rows: arr(PrRow) },
	methods: {
		/** Takes a pull request off a session's list; it comes back if the agent names it again. */
		hide: method(obj({ session: SessionId, key: str() })),
	},
});
