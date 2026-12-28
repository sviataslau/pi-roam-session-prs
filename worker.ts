// The session pull requests plugin on a session's worker: it reads what the agent writes and tells the server the
// pull requests found there.
//
// A pull request counts when the agent's own message links to it, or when a tool call that ran `gh pr create` printed
// its link. Links other tools print (`gh pr list`, a web page) don't count: the agent only looked at those. The first
// answer of a conversation after the worker starts also reads the earlier messages the conversation still holds (those
// since its last compaction), so a session that made its pull requests before the plugin was installed gets its list.

import { type Context, contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, GenerationTask, hook } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { PrsReport, type SeenPr } from "./board.ts";
import { prsPlugin } from "./plugin.ts";
import { createsPullRequest, findPullRequests } from "./scan.ts";

/** Most earlier entries read for a conversation's history, the newest first. */
const HISTORY_ENTRIES = 4000;
const HISTORY_PAGE = 200;

/** A message as an entry or a response carries it: only its role and the texts and calls in it are read. */
type Message = { readonly role?: unknown; readonly content?: unknown };

/** The texts of a message's content: its own words, not its thinking nor its calls. */
function textsOf(message: Message): string {
	if (typeof message.content === "string") return message.content;
	if (!Array.isArray(message.content)) return "";
	let text = "";
	for (const part of message.content as readonly { type?: unknown; text?: unknown }[]) {
		if (part?.type === "text" && typeof part.text === "string") text += `${part.text}\n`;
	}
	return text;
}

/** Whether an assistant message calls a tool that runs `gh pr create`. */
function callsCreate(message: Message): boolean {
	if (!Array.isArray(message.content)) return false;
	return (message.content as readonly { type?: unknown; arguments?: unknown }[]).some(
		(part) => part?.type === "toolCall" && createsPullRequest(JSON.stringify(part.arguments ?? {})),
	);
}

/**
 * Tells the server `prs`, just named, and `earlier`, found in the history. Never throws: the list is a convenience,
 * an answer must not fail over it.
 */
async function tell(prs: readonly SeenPr[], earlier: readonly SeenPr[], context: Context): Promise<void> {
	if (prs.length === 0 && earlier.length === 0) return;
	try {
		await chord(async (ctx) => (await ctx.get(PrsReport, {})).report({ prs: [...prs], earlier: [...earlier] }, ctx), context);
	} catch (error) {
		console.warn("session pull requests: the server was not told:", error instanceof Error ? error.message : error);
	}
}

export default defineFacet((host) => {
	contribute(host, prsPlugin.id("agent"), (part) => {
		/** The conversations whose earlier messages this worker has read. */
		const read = new Set<string>();
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: prsPlugin.id("agent"),
				hooks: [
					hook(GenerationTask, {
						afterResponse: async (message, api, context) => {
							const found = findPullRequests(textsOf(message));
							const conversation = String(api.conversationId);
							let earlier: SeenPr[] = [];
							if (!read.has(conversation)) {
								read.add(conversation);
								try {
									let cursor: Parameters<typeof api.entries>[2];
									let left = HISTORY_ENTRIES;
									let text = "";
									do {
										const page = await api.entries({ order: "descending" }, HISTORY_PAGE, cursor, context);
										for (const entry of page.items) {
											for (const earlier of entry.model ?? []) if (earlier.role === "assistant") text += textsOf(earlier);
										}
										left -= page.items.length;
										cursor = page.items.length === 0 ? undefined : page.next;
									} while (cursor !== undefined && left > 0);
									earlier = findPullRequests(text);
								} catch (error) {
									console.warn("session pull requests: the history was not read:", error instanceof Error ? error.message : error);
								}
							}
							await tell(found, earlier, context);
						},
						afterTools: async (assistant, results, api, context) => {
							try {
								const calls = (await api.entry(assistant, context))?.model ?? [];
								if (!calls.some((message) => message.role === "assistant" && callsCreate(message))) return undefined;
								let text = "";
								for (const id of results) {
									for (const result of (await api.entry(id, context))?.model ?? []) {
										if (result.role === "toolResult") text += textsOf(result);
									}
								}
								await tell(findPullRequests(text), [], context);
							} catch (error) {
								console.warn("session pull requests: a tool round was not read:", error instanceof Error ? error.message : error);
							}
							return undefined;
						},
					}),
				],
			}),
		]);
	});
});
