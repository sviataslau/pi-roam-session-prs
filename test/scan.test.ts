import assert from "node:assert/strict";
import { it } from "node:test";
import { createsPullRequest, FRESH_MS, findPullRequests, isDue, parseView, saysMissing } from "../scan.ts";

it("finds each pull request once, by its whole link", () => {
	const found = findPullRequests(
		[
			"Opened https://github.com/Acme/Web/pull/12 for review.",
			"See also https://github.com/acme/web/pull/12/files#diff-1 and http://www.github.com/acme/api/pull/7.",
			"Not these: acme/web#13, https://github.com/acme/web/issues/14, https://github.com/acme/web/pull/abc",
		].join("\n"),
	);
	assert.deepEqual(
		found.map((pr) => [pr.key, pr.url, pr.number]),
		[
			["acme/web#12", "https://github.com/Acme/Web/pull/12", 12],
			["acme/api#7", "https://github.com/acme/api/pull/7", 7],
		],
	);
	assert.deepEqual(findPullRequests("nothing here"), []);
});

it("knows a call that creates a pull request", () => {
	assert.equal(createsPullRequest('{"command":"cd repo && gh pr create --fill"}'), true);
	assert.equal(createsPullRequest('{"command":"gh  pr\\tcreate -t x"}'.replace("\\t", " ")), true);
	assert.equal(createsPullRequest('{"command":"gh pr list"}'), false);
});

it("reads what gh printed", () => {
	assert.deepEqual(parseView('{"isDraft":true,"state":"OPEN","title":"Add a thing"}'), {
		title: "Add a thing",
		state: "OPEN",
		draft: true,
	});
	assert.deepEqual(parseView('{"isDraft":false,"state":"MERGED","title":"x"}'), { title: "x", state: "MERGED", draft: false });
	assert.equal(parseView('{"state":"WHAT","title":"x"}'), undefined);
	assert.equal(parseView("not json"), undefined);
	assert.equal(saysMissing("GraphQL: Could not resolve to a PullRequest with the number of 99."), true);
	assert.equal(saysMissing("connection reset"), false);
});

it("asks again by what is known", () => {
	const now = 1_000_000_000;
	const known = (more: Partial<Parameters<typeof isDue>[0] & object>) => ({ state: "OPEN", missing: false, error: "", at: now, ...more });
	assert.equal(isDue(undefined, now), true);
	assert.equal(isDue(known({}), now + 1000), false);
	assert.equal(isDue(known({}), now + FRESH_MS.open + 1), true);
	assert.equal(isDue(known({ state: "MERGED" }), now + FRESH_MS.open + 1), false);
	assert.equal(isDue(known({ state: "MERGED" }), now + FRESH_MS.settled + 1), true);
	assert.equal(isDue(known({ state: "", error: "boom" }), now + FRESH_MS.error + 1), true);
	assert.equal(isDue(known({ state: "", missing: true, error: "not found" }), now + 10 * FRESH_MS.settled), false);
});
