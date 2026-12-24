export declare const core: {
    extends: import("oxlint").OxlintConfig[];
    env: import("oxlint").OxlintEnv | undefined;
    ignorePatterns: string[] | undefined;
    jsPlugins: {
        name: string;
        specifier: string;
    }[];
    options: {
        reportUnusedDisableDirectives: "error";
    };
    overrides: ({
        files: string[];
        rules: {
            "zknicker/no-wall-clock-in-tests": "error";
            "zknicker/no-em-dash-copy"?: undefined;
        };
        excludeFiles?: undefined;
    } | {
        files: string[];
        excludeFiles: string[];
        rules: {
            "zknicker/no-em-dash-copy": "error";
            "zknicker/no-wall-clock-in-tests"?: undefined;
        };
    })[];
    rules: {
        "landmines/no-comments": ["error", {
            allow: "WARNING"[];
            publicApi: string[];
        }];
        "zknicker/require-suppression-reason": "error";
    };
};
