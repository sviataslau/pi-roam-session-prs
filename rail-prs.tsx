// The pull requests in the coding rail, a list under each session's row: its state's mark in the state's colour, its
// number and its title, the newest named first. A press opens it on GitHub; the cross that shows on a row under the
// pointer takes it off the list. A list longer than five is cut, with a line to show the rest.
//
// The rail has no place of its own under a row, so each list is drawn into an element this component adds to the
// row's item (found by the rail's own `data-coding-item`); a session whose row isn't shown has no list.

import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { type PrRow, PrsBoard } from "./board.ts";
import styles from "./rail-prs.module.css";

const ROWS = ["rows"] as const;

/** How often the rows are looked for. */
const LOOK_MS = 1000;

/** A list shows this many until it is opened. */
const CUT_AT = 5;

const MARK = "data-session-prs";

/** The pull requests to show, by session, the newest named first. */
export function bySessionOf(rows: readonly PrRow[]): Map<string, PrRow[]> {
	const by = new Map<string, PrRow[]>();
	for (const row of rows) {
		const list = by.get(row.session);
		if (list === undefined) by.set(row.session, [row]);
		else list.push(row);
	}
	for (const list of by.values()) list.sort((a, b) => b.last - a.last || b.number - a.number);
	return by;
}

/** A pull request's look by what GitHub said: which mark, which colour, and the word for it. */
export function lookOf(pr: Pick<PrRow, "state" | "draft" | "failed">): { tone: Tone; label: string } {
	if (pr.state === "MERGED") return { tone: "merged", label: "Merged" };
	if (pr.state === "CLOSED") return { tone: "closed", label: "Closed" };
	if (pr.state === "OPEN") return pr.draft ? { tone: "draft", label: "Draft" } : { tone: "open", label: "Open" };
	return pr.failed ? { tone: "unknown", label: "Couldn't read from GitHub" } : { tone: "unknown", label: "Loading…" };
}

type Tone = "open" | "draft" | "merged" | "closed" | "unknown";

/** The element under each of `sessions`' rows to draw into, made where the row shows and removed with its list. */
function useRowTargets(sessions: readonly string[]): ReadonlyMap<string, Element> {
	const [targets, setTargets] = useState<ReadonlyMap<string, Element>>(new Map());
	const key = sessions.join(" ");
	useEffect(() => {
		const wanted = key === "" ? [] : key.split(" ");
		const look = () => {
			const next = new Map<string, Element>();
			for (const session of wanted) {
				const item = document.querySelector(`[data-coding-item="${CSS.escape(session)}"][data-coding-item-of="session"]`);
				if (item === null) continue;
				let target = item.querySelector(`:scope > [${MARK}]`);
				if (target === null) {
					target = document.createElement("div");
					target.setAttribute(MARK, session);
					// Under the row's own line, and under the session's running jobs where the background jobs plugin shows them.
					const above = item.querySelector(":scope > [data-background-jobs]") ?? item.firstElementChild;
					if (above === null) item.append(target);
					else above.after(target);
				}
				next.set(session, target);
			}
			for (const stale of document.querySelectorAll(`[${MARK}]`)) {
				if (next.get(stale.getAttribute(MARK) ?? "") !== stale) stale.remove();
			}
			setTargets((before) =>
				before.size === next.size && [...next].every(([session, element]) => before.get(session) === element) ? before : next,
			);
		};
		look();
		const timer = setInterval(look, LOOK_MS);
		return () => clearInterval(timer);
	}, [key]);
	useEffect(
		() => () => {
			for (const left of document.querySelectorAll(`[${MARK}]`)) left.remove();
		},
		[],
	);
	return targets;
}

/** The rail's pull requests (see the file's head). Draws nothing where the rail's header shows it. */
export function RailPrs() {
	const hold = useHeld(PrsBoard, {}, ROWS);
	const ready = hold.kind === "ready" ? hold.held : undefined;
	const rows: readonly PrRow[] = ready?.data.rows ?? NONE;
	const bySession = useMemo(() => bySessionOf(rows), [rows]);
	const targets = useRowTargets([...bySession.keys()]);
	const action = useAction();
	const hide = ready?.plain.hide;
	return (
		<>
			{[...bySession].map(([session, prs]) => {
				const target = targets.get(session);
				return target === undefined
					? null
					: createPortal(
							<PrList
								onHide={hide === undefined ? undefined : (pr) => void action.run((ctx) => hide({ session: pr.session, key: pr.key }, ctx))}
								prs={prs}
							/>,
							target,
							session,
						);
			})}
		</>
	);
}

const NONE: readonly PrRow[] = [];

const STROKE = {
	fill: "none",
	stroke: "currentColor",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	strokeWidth: 2,
	viewBox: "0 0 24 24",
} as const;

/** A pull request's mark by its state (Lucide's git-pull-request, -draft, -closed and git-merge). */
const MARKS: Record<Tone, ReactNode> = {
	open: (
		<svg aria-hidden="true" {...STROKE}>
			<circle cx="18" cy="18" r="3" />
			<circle cx="6" cy="6" r="3" />
			<path d="M13 6h3a2 2 0 0 1 2 2v7" />
			<path d="M6 9v12" />
		</svg>
	),
	draft: (
		<svg aria-hidden="true" {...STROKE}>
			<circle cx="18" cy="18" r="3" />
			<circle cx="6" cy="6" r="3" />
			<path d="M18 6V5" />
			<path d="M18 11v-1" />
			<path d="M6 9v12" />
		</svg>
	),
	merged: (
		<svg aria-hidden="true" {...STROKE}>
			<circle cx="18" cy="18" r="3" />
			<circle cx="6" cy="6" r="3" />
			<path d="M6 21V9a9 9 0 0 0 9 9" />
		</svg>
	),
	closed: (
		<svg aria-hidden="true" {...STROKE}>
			<circle cx="6" cy="6" r="3" />
			<path d="M6 9v12" />
			<path d="m21 3-6 6" />
			<path d="m21 9-6-6" />
			<path d="M18 11.5V15" />
			<circle cx="18" cy="18" r="3" />
		</svg>
	),
	unknown: (
		<svg aria-hidden="true" {...STROKE}>
			<circle cx="18" cy="18" r="3" />
			<circle cx="6" cy="6" r="3" />
			<path d="M13 6h3a2 2 0 0 1 2 2v7" />
			<path d="M6 9v12" />
		</svg>
	),
};

function PrList({ prs, onHide }: { readonly prs: readonly PrRow[]; readonly onHide: ((pr: PrRow) => void) | undefined }) {
	const [open, setOpen] = useState(false);
	const shown = open || prs.length <= CUT_AT + 1 ? prs : prs.slice(0, CUT_AT);
	return (
		<div className={styles.list} data-session-pr-list="">
			{shown.map((pr) => {
				const look = lookOf(pr);
				const title = pr.title === "" ? `${pr.owner}/${pr.repo}` : pr.title;
				return (
					<div className={`${styles.pr} ${styles[look.tone]}`} data-session-pr={pr.key} data-session-pr-state={look.tone} key={pr.key}>
						<a
							className={styles.link}
							href={pr.url}
							rel="noreferrer noopener"
							target="_blank"
							title={`${look.label} · ${pr.owner}/${pr.repo}#${pr.number}${pr.title === "" ? "" : ` · ${pr.title}`}`}
						>
							<span className={styles.mark}>{MARKS[look.tone]}</span>
							<span className={styles.number}>#{pr.number}</span>
							<span className={styles.title}>{title}</span>
						</a>
						{onHide === undefined ? null : (
							<button aria-label="Remove from the list" className={styles.hide} onClick={() => onHide(pr)} title="Remove from the list" type="button">
								<svg aria-hidden="true" {...STROKE}>
									<path d="M18 6 6 18" />
									<path d="m6 6 12 12" />
								</svg>
							</button>
						)}
					</div>
				);
			})}
			{prs.length > CUT_AT + 1 ? (
				<button className={styles.more} data-session-pr-more="" onClick={() => setOpen(!open)} type="button">
					{open ? "Show fewer" : `Show ${prs.length - CUT_AT} more`}
				</button>
			) : null}
		</div>
	);
}
