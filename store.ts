// The plugin's store on the server (`PrsStore`): one row per session and pull request it named, and one row per pull
// request with what GitHub last said of it (shared by every session that names it). Server code of this plugin only:
// it checks no caller.

import {
	arr,
	bool,
	type FacetHost,
	int,
	method,
	num,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { SeenPr } from "./board.ts";
import { prsPlugin } from "./plugin.ts";

/** A session's pull request as stored. `hidden`: a person took it off the list. */
const StoredPr = obj({
	session: SessionId,
	key: str(),
	url: str(),
	owner: str(),
	repo: str(),
	number: int(),
	first: num(),
	last: num(),
	hidden: bool(),
});

/** A session's pull request as stored (see `StoredPr`). */
export type StoredPr = Static<typeof StoredPr>;

/**
 * What GitHub last said of a pull request, at `at`: its `title`, `state` (`OPEN`, `MERGED`, `CLOSED`; `""`: never
 * read) and whether it is a draft; `missing`: GitHub has no such pull request; `error`: why the last ask failed
 * (`""`: it didn't).
 */
const StoredInfo = obj({
	key: str(),
	title: str(),
	state: str(),
	draft: bool(),
	missing: bool(),
	error: str(),
	at: num(),
});

/** What GitHub last said of a pull request (see `StoredInfo`). */
export type StoredInfo = Static<typeof StoredInfo>;

export const PrsStore = prsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		prs: queries(StoredPr, { all: obj({}) }),
		infos: queries(StoredInfo, { all: obj({}) }),
		/**
		 * A session named `prs` at `at`: new ones are added, known ones shown again and moved up. `earlier` are ones from
		 * its history: added where unknown, a known one left as it is.
		 */
		seen: method(obj({ session: SessionId, prs: arr(SeenPr), earlier: arr(SeenPr), at: num() })),
		/** Takes a session's pull request off its list. */
		hide: method(obj({ session: SessionId, key: str() })),
		/** Keeps what GitHub said of a pull request. */
		setInfo: method(StoredInfo),
	},
});

const Prs = prsPlugin.table("prs", {
	version: 1,
	columns: {
		session: SessionId,
		key: str(),
		url: str(),
		owner: str(),
		repo: str(),
		number: int(),
		first: num(),
		last: num(),
		hidden: bool(),
	},
	key: ["session", "key"],
});

const Infos = prsPlugin.table("infos", {
	version: 1,
	columns: { key: str(), title: str(), state: str(), draft: bool(), missing: bool(), error: str(), at: num() },
	key: ["key"],
});

/** Serves `PrsStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(PrsStore, (_params, self) => {
		const prs = self.table(Prs);
		const infos = self.table(Infos);
		return {
			prs: self.queries(
				prs,
				{
					map: ({ session, key, url, owner, repo, number, first, last, hidden }) => ({
						session,
						key,
						url,
						owner,
						repo,
						number,
						first,
						last,
						hidden,
					}),
					reads: ["session", "key", "url", "owner", "repo", "number", "first", "last", "hidden"],
				},
				{ all: (_args: Record<string, never>) => query(Prs) },
			),
			infos: self.queries(
				infos,
				{
					map: ({ key, title, state, draft, missing, error, at }) => ({ key, title, state, draft, missing, error, at }),
					reads: ["key", "title", "state", "draft", "missing", "error", "at"],
				},
				{ all: (_args: Record<string, never>) => query(Infos) },
			),
			seen: ({ session, prs: named, earlier, at }, ctx) =>
				self.tx(async (tx) => {
					const now = new Set<string>();
					for (const pr of named) {
						if (now.has(pr.key)) continue;
						now.add(pr.key);
						const row = await tx.get(prs, { session, key: pr.key });
						if (row === undefined) tx.put(prs, { session, ...pr, first: at, last: at, hidden: false });
						else tx.update(prs, { session, key: pr.key }, { last: at, hidden: false });
					}
					for (const pr of earlier) {
						if (now.has(pr.key)) continue;
						now.add(pr.key);
						if ((await tx.get(prs, { session, key: pr.key })) === undefined)
							tx.put(prs, { session, ...pr, first: at, last: at, hidden: false });
					}
					return null;
				}, ctx),
			hide: ({ session, key }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(prs, { session, key })) !== undefined) tx.update(prs, { session, key }, { hidden: true });
					return null;
				}, ctx),
			setInfo: (info, ctx) =>
				self.tx(async (tx) => {
					tx.put(infos, info);
					return null;
				}, ctx),
		};
	});
}
