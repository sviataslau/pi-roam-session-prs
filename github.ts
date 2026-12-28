// GitHub asked through the `gh` CLI on the Pi's machine: a pull request's title, state and whether it is a draft.
// `gh` must be installed and signed in there (`gh auth login`), for an account that may read the repositories.

import { execFile } from "node:child_process";
import { type PrState, parseView, saysMissing } from "./scan.ts";

/** How long one ask may take. */
const TIMEOUT_MS = 20_000;

/** What an ask answered: the pull request, that GitHub has none, or why the ask failed. */
export type Asked =
	| { readonly kind: "found"; readonly title: string; readonly state: PrState; readonly draft: boolean }
	| { readonly kind: "missing"; readonly error: string }
	| { readonly kind: "failed"; readonly error: string };

/** Asks GitHub about the pull request at `url`. Never throws. */
export function ask(url: string): Promise<Asked> {
	return new Promise((resolve) => {
		execFile(
			"gh",
			["pr", "view", url, "--json", "title,state,isDraft"],
			{ timeout: TIMEOUT_MS, maxBuffer: 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
			(error, stdout, stderr) => {
				if (error !== null) {
					const why =
						(error as NodeJS.ErrnoException).code === "ENOENT"
							? "the gh CLI is not installed on the Pi's machine"
							: String(stderr).trim() || error.message;
					resolve(saysMissing(why) ? { kind: "missing", error: why } : { kind: "failed", error: why.slice(0, 500) });
					return;
				}
				const view = parseView(String(stdout));
				resolve(view === undefined ? { kind: "failed", error: "gh printed something unreadable" } : { kind: "found", ...view });
			},
		);
	});
}
