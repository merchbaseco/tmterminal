import type { ESTree } from "@oxlint/plugins";
/**
 * JS plugins visit an ESLint AST. `@oxlint/plugins` types the Oxc AST,
 * which names a string literal `StringLiteral` instead of `Literal`.
 */
export interface EslintNode {
    type: string;
    value?: unknown;
    name?: string;
    computed?: boolean;
    object?: EslintNode;
    property?: EslintNode;
    callee?: EslintNode;
    arguments?: readonly unknown[];
}
export declare const eslintNode: (node: ESTree.Node) => EslintNode;
