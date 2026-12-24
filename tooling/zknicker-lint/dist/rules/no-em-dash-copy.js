import { defineRule } from "@oxlint/plugins";
import { eslintNode } from "../eslint-node.js";
const emDash = "\u2014";
const textOf = (node) => {
    const carrier = eslintNode(node);
    if (carrier.type === "Literal" && typeof carrier.value === "string") {
        return carrier.value;
    }
    if (carrier.type === "TemplateElement") {
        const cooked = carrier.value;
        if (typeof cooked === "object" &&
            cooked !== null &&
            "cooked" in cooked &&
            typeof cooked.cooked === "string") {
            return cooked.cooked;
        }
    }
    if (carrier.type === "JSXText" && typeof carrier.value === "string") {
        return carrier.value;
    }
    return null;
};
export default defineRule({
    meta: {
        type: "suggestion",
        docs: {
            description: "Disallow em dashes in strings and JSX text.",
        },
    },
    create(context) {
        const report = (node) => {
            const text = textOf(node);
            if (text?.includes(emDash)) {
                context.report({
                    message: "App copy cannot use an em dash.",
                    node,
                });
            }
        };
        return {
            JSXText: report,
            Literal: report,
            TemplateElement: report,
        };
    },
});
