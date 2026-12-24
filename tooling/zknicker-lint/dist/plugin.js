import { definePlugin } from "@oxlint/plugins";
import noEmDashCopy from "./rules/no-em-dash-copy.js";
import noWallClockInTests from "./rules/no-wall-clock-in-tests.js";
import requireSuppressionReason from "./rules/require-suppression-reason.js";
export default definePlugin({
    meta: { name: "zknicker" },
    rules: {
        "no-em-dash-copy": noEmDashCopy,
        "no-wall-clock-in-tests": noWallClockInTests,
        "require-suppression-reason": requireSuppressionReason,
    },
});
