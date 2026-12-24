import { defineRule } from "@oxlint/plugins";
import { eslintNode } from "../eslint-node.js";
const testFilePattern = /(?:\.(?:test|spec)|(?:feature-test|regression-test|contract-check|evaluation-check|render-check))\.[cm]?[jt]sx?$|[\\/]__tests__[\\/]/u;
// A file that installs a fake clock may read Date.now() to observe it.
const fakeClockPattern = /\b(?:useFakeTimers|setSystemTime)\s*\(/u;
const message = "Tests should not read the wall clock with Date.now() or new Date(). Use a fake clock.";
const isDateNow = (node) => {
    const callee = node.callee;
    if (callee?.type !== "MemberExpression" || callee.computed !== false) {
        return false;
    }
    return (callee.object?.type === "Identifier" &&
        callee.object.name === "Date" &&
        callee.property?.type === "Identifier" &&
        callee.property.name === "now");
};
const isBareNewDate = (node) => node.callee?.type === "Identifier" &&
    node.callee.name === "Date" &&
    (node.arguments?.length ?? 0) === 0;
export default defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Disallow Date.now() and new Date() in tests unless the file fakes the clock.",
        },
    },
    create(context) {
        if (!testFilePattern.test(context.filename)) {
            return {};
        }
        if (fakeClockPattern.test(context.sourceCode.getText())) {
            return {};
        }
        return {
            CallExpression(node) {
                if (!isDateNow(eslintNode(node))) {
                    return;
                }
                context.report({ message, node });
            },
            NewExpression(node) {
                if (!isBareNewDate(eslintNode(node))) {
                    return;
                }
                context.report({ message, node });
            },
        };
    },
});
