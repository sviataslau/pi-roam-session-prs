// The session pull requests plugin on the server: its store, the board the workers report to and the owners' pages
// read, and the refresher that asks GitHub about each pull request, at once when it is new and again as it ages
// (`isDue`), for as long as the Pi runs.

import {
	allow,
	constant,
	contribute,
	defineFacet,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { type PrRow, PrsBoard, PrsReport } from "./board.ts";
import { ask } from "./github.ts";
import { prsPlugin } from "./plugin.ts";
import { isDue } from "./scan.ts";
import { PrsStore, type StoredInfo, type StoredPr, serveStore } from "./store.ts";

/** Most rows of each table the server reads: far more than a Pi's sessions name. */
const MOST_ROWS = 5000;

/** How often the refresher looks for pull requests to ask about. */
const LOOK_MS = 5000;

/** Most asks under way at once. */
const ASKS_AT_ONCE = 4;

/** An open pull request no session named for this long is asked about no more; its last state stays. */
const WATCHED_FOR_MS = 60 * 24 * 60 * 60_000;

/** The rows the page shows: each session's pull requests not hidden and not missing, with what GitHub said. */
export function boardRows(prs: readonly StoredPr[], infos: readonly StoredInfo[]): PrRow[] {
	const byKey = new Map(infos.map((info) => [info.key, info]));
	const rows: PrRow[] = [];
	for (const { hidden, ...pr } of prs) {
		const info = byKey.get(pr.key);
		if (hidden || info?.missing === true) continue;
		rows.push({
			...pr,
			title: info?.title ?? "",
			state: info?.state ?? "",
			draft: info?.draft ?? false,
			failed: info !== undefined && info.error !== "" && info.state === "",
		});
	}
	return rows;
}

/** The pull requests to ask GitHub about now, the ones never asked about first. */
export function dueNow(prs: readonly StoredPr[], infos: readonly StoredInfo[], now: number): StoredPr[] {
	const byKey = new Map(infos.map((info) => [info.key, info]));
	const due = new Map<string, StoredPr>();
	for (const pr of prs) {
		if (pr.hidden || due.has(pr.key)) continue;
		const info = byKey.get(pr.key);
		if (info !== undefined && now - pr.last > WATCHED_FOR_MS) continue;
		if (isDue(info, now)) due.set(pr.key, pr);
	}
	return [...due.values()].sort((a, b) => (byKey.get(a.key)?.at ?? 0) - (byKey.get(b.key)?.at ?? 0));
}

/** The refresher: held from the server's start, it has no members of its own. */
const PrsRefresher = prsPlugin.local("refresher", { version: 1, params: {}, members: {} });

function serveRefresher(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(PrsRefresher, (_params, self) => {
		const store = self.get(PrsStore, {});
		const prs = self.liveQuery(store.prs.all, {}, { first: MOST_ROWS });
		const infos = self.liveQuery(store.infos.all, {}, { first: MOST_ROWS });
		const known = self.derive([prs, infos], ([named, said]) => ({ prs: named.rows, infos: said.rows }));
		/** The pull requests being asked about now, so a slow ask isn't started twice. */
		const asking = new Set<string>();
		self.onLive(async (ctx) => {
			const signal = ctx.abortSignal;
			const keep = await ctx.get(PrsStore, {});
			const refresh = async (pr: StoredPr) => {
				asking.add(pr.key);
				try {
					const asked = await ask(pr.url);
					const before = known.value.infos.find((info) => info.key === pr.key);
					const at = Date.now();
					await keep.setInfo(
						asked.kind === "found"
							? { key: pr.key, title: asked.title, state: asked.state, draft: asked.draft, missing: false, error: "", at }
							: {
									key: pr.key,
									title: before?.title ?? "",
									state: before?.state ?? "",
									draft: before?.draft ?? false,
									missing: asked.kind === "missing",
									error: asked.error,
									at,
								},
						ctx,
					);
				} catch (error) {
					console.warn("session pull requests: a pull request's state was not kept:", error instanceof Error ? error.message : error);
				} finally {
					asking.delete(pr.key);
				}
			};
			while (signal?.aborted !== true) {
				const now = Date.now();
				const due = dueNow(known.value.prs, known.value.infos, now).filter((pr) => !asking.has(pr.key));
				for (const pr of due.slice(0, Math.max(0, ASKS_AT_ONCE - asking.size))) void refresh(pr);
				await new Promise<void>((resolve) => {
					const timer = setTimeout(resolve, LOOK_MS);
					signal?.addEventListener(
						"abort",
						() => {
							clearTimeout(timer);
							resolve();
						},
						{ once: true },
					);
				});
			}
		});
		return {};
	});
	// Held from the start: states are kept up to date whether or not a page shows them.
	contribute(host, prsPlugin.id("refresher-held"), (self) => {
		self.get(PrsRefresher, {});
	});
}

export default defineFacet((host) => {
	serveStore(host);
	serveRefresher(host);
	host.serve(
		PrsReport,
		(_params, _principal, { session }, self) => {
			const store = self.get(PrsStore, {});
			return { report: ({ prs, earlier }, ctx) => store.seen({ session, prs, earlier, at: Date.now() }, ctx) };
		},
		{ admit: workerOnly },
	);
	host.serve(
		PrsBoard,
		(_params, _principal, _admitted, self) => {
			const store = self.get(PrsStore, {});
			const prs = self.liveQuery(store.prs.all, {}, { first: MOST_ROWS });
			const infos = self.liveQuery(store.infos.all, {}, { first: MOST_ROWS });
			return {
				rows: self.derive([prs, infos], ([named, said]) => boardRows(named.rows, said.rows)),
				hide: (args, ctx) => store.hide(args, ctx),
			};
		},
		{ admit: admitOwner },
	);
});

/** Admits a session's worker with its session: a worker reports its own session's pull requests only. */
function workerOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(
		principal.kind === "worker" ? allow({ session: principal.session }) : deny("session pull requests: a session's worker only"),
	);
}
