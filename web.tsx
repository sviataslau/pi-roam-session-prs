// The session pull requests plugin on the page: each session's pull requests listed under its row in the coding rail.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { prsPlugin } from "./plugin.ts";
import { RailPrs } from "./rail-prs.tsx";

export default defineFacet((_host, self) => {
	self.contribute(CodingRailSections, [{ slot: "header", part: prsPlugin.id("rail"), order: 91, component: RailPrs }]);
});
