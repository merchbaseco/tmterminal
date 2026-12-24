import { defineRule } from "@oxlint/plugins";
const directivePattern = /(?:oxlint|eslint)-disable(?:-next-line|-line)?\b([^]*?)$/u;
const minimumReasonLength = 10;
const reasonFor = (comment) => {
    const match = directivePattern.exec(comment);
    if (!match) {
        return null;
    }
    const reason = match[1]?.split("--")[1]?.trim() ?? "";
    return reason.length >= minimumReasonLength ? reason : "";
};
export default defineRule({
    meta: {
        type: "suggestion",
        docs: {
            description: "Require an oxlint or eslint disable comment to include a reason after --.",
        },
    },
    create(context) {
        return {
            Program() {
                for (const comment of context.sourceCode.getAllComments()) {
                    const reason = reasonFor(comment.value);
                    if (reason === null || reason.length > 0) {
                        continue;
                    }
                    context.report({
                        message: "A disable comment needs a reason after --, at least 10 characters.",
                        node: comment,
                    });
                }
            },
        };
    },
});
