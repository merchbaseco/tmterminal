import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const repositoryRoot = process.cwd();
const schemaPath = join(repositoryRoot, ".env.schema");
const composePath = join(repositoryRoot, "compose.yml");
const dockerfilePath = join(repositoryRoot, "Dockerfile");

const varlockBuiltins = new Set(["VARLOCK_ENV"]);

const schemaItemPattern = /^([A-Z][A-Z0-9_]*)=/u;
const envReadPattern = /^.*\.env\./u;
const composeEntryPattern = /^\s*(?:-\s*([A-Z][A-Z0-9_]*)(?:[:=]|\s*$)|([A-Z][A-Z0-9_]*)[:=])/u;
const dockerfileArgPattern = /^ARG\s+([A-Z][A-Z0-9_]*)/gmu;
const nonSpacePattern = /\S/u;

const platformLiteralNames = new Set([
  "POSTGRES_DB",
  "POSTGRES_PASSWORD",
  "POSTGRES_USER",
  "NODE_ENV",
]);

// WARNING: already-installed `tt` releases read these names on users' machines.
const outOfContractNames = new Set([
  "MERCHBASE_API_KEY",
  "TMTERMINAL_BASE_URL",
  "DEV",
  "HOME",
  "NODE_ENV",
  "PATH",
]);

const notDeliveredNames = new Map([
  [
    "TMTERMINAL_API_PORT",
    "host port binding and Vite dev-server proxy target, not a container value",
  ],
  ["TMTERMINAL_WEB_PORT", "host port binding, not a container value"],
  ["TMTERMINAL_DATABASE_PUBLISHED_PORT", "host port binding for the database container"],
  ["TMTERMINAL_DATABASE_HOST", "composed into TMTERMINAL_DATABASE_URL before delivery"],
  ["TMTERMINAL_DATABASE_PORT", "composed into TMTERMINAL_DATABASE_URL before delivery"],
  [
    "TMTERMINAL_DATABASE_NAME",
    "composed into the URL; reaches the database container as POSTGRES_DB",
  ],
  [
    "TMTERMINAL_DATABASE_USER",
    "composed into the URL; reaches the database container as POSTGRES_USER",
  ],
  [
    "TMTERMINAL_DATABASE_PASSWORD",
    "composed into the URL; reaches the database container as POSTGRES_PASSWORD",
  ],
  ["TMTERMINAL_DEV_HOST", "development server bind address, not a container value"],
  [
    "TMTERMINAL_DEV_OPERATOR_MERCHBASE_USER_ID",
    "development-only operator surface; never delivered to production",
  ],
  ["TMTERMINAL_REVISION", "build argument and image tag, not a runtime value"],
]);

interface SchemaItem {
  hasExplicitSensitivity: boolean;
  isInternal: boolean;
  isSensitive: boolean;
  name: string;
}

const readSchemaItems = (): SchemaItem[] => {
  const contents = readFileSync(schemaPath, "utf8");
  const dividerIndex = contents.indexOf("\n# ---");
  const body = dividerIndex === -1 ? contents : contents.slice(dividerIndex + 6);

  const items: SchemaItem[] = [];
  let decorators: string[] = [];

  for (const line of body.split("\n")) {
    if (line.startsWith("#")) {
      decorators.push(line);
      continue;
    }

    const name = schemaItemPattern.exec(line)?.[1];
    if (name) {
      const attached = decorators.join(" ");
      items.push({
        hasExplicitSensitivity: attached.includes("@sensitive") || attached.includes("@public"),
        isInternal: attached.includes("@internal"),
        isSensitive: attached.includes("@sensitive"),
        name,
      });
    }

    decorators = [];
  }

  return items;
};

const sourceScanArgs = [
  "apps",
  "packages",
  "scripts",
  "--include=*.ts",
  "--include=*.tsx",
  "--exclude=*.test.ts",
  "--exclude=*.test.tsx",
  "--exclude=*.d.ts",
  "--exclude-dir=node_modules",
  "--exclude-dir=dist",
  "--exclude=env-contract-check.ts",
];

const grepSource = (args: string[], paths: string[] = sourceScanArgs): string => {
  try {
    return execFileSync("grep", [...args, ...paths], { cwd: repositoryRoot, encoding: "utf8" });
  } catch {
    return "";
  }
};

const readExplicitSourceNames = (): Set<string> => {
  const output = grepSource(["-rhoE", "(process|import\\.meta)\\.env\\.[A-Z][A-Z0-9_]*"]);
  const names = new Set<string>();
  for (const match of output.split("\n")) {
    const name = match.replace(envReadPattern, "").trim();
    if (name) {
      names.add(name);
    }
  }
  return names;
};

const isMentionedInSource = (name: string): boolean => grepSource(["-rlF", name]).trim().length > 0;

const consumerPaths = [
  "apps",
  "packages",
  "scripts",
  ".agents/cloud",
  ".cursor",
  ".codex",
  ".github",
  "compose.yml",
  "Dockerfile",
  ".npmrc",
  "bunfig.toml",
  "package.json",
];

const isMentionedAnywhere = (name: string): boolean =>
  isMentionedInSource(name) ||
  grepSource(
    [
      "-rlF",
      name,
      "--exclude-dir=node_modules",
      "--exclude-dir=dist",
      "--exclude=env-contract-check.ts",
    ],
    consumerPaths
  ).trim().length > 0;

const readComposeBlocks = (blockHeader: string, headerIndent: number) => {
  const lines = readFileSync(composePath, "utf8").split("\n");
  const names: string[] = [];
  let inside = false;

  for (const line of lines) {
    const indent = line.search(nonSpacePattern);
    const isHeader = line.trimEnd().endsWith(blockHeader) && indent === headerIndent;

    if (!inside) {
      inside = isHeader;
      continue;
    }

    if (line.trim() === "" || line.trimStart().startsWith("#")) {
      continue;
    }

    if (indent <= headerIndent) {
      inside = isHeader;
      continue;
    }

    const match = composeEntryPattern.exec(line);
    const name = match?.[1] ?? match?.[2];
    if (name) {
      names.push(name);
    }
  }

  return names;
};

const readSchemaReferencedNames = (): Set<string> => {
  const contents = readFileSync(schemaPath, "utf8");
  const names = new Set<string>();
  for (const [, name] of contents.matchAll(/\$\{?([A-Z][A-Z0-9_]*)\}?/gu)) {
    if (name) {
      names.add(name);
    }
  }
  return names;
};

const readDockerfileArgs = (): string[] =>
  [...readFileSync(dockerfilePath, "utf8").matchAll(dockerfileArgPattern)].flatMap(
    (match) => match[1] ?? []
  );

const sorted = (names: Iterable<string>) => [...names].sort();

const schemaItems = readSchemaItems();
const deliverableNames = new Set(
  schemaItems
    .filter((item) => !(item.isInternal || varlockBuiltins.has(item.name)))
    .map((item) => item.name)
);
const explicitSourceNames = readExplicitSourceNames();
const composeEnvNames = new Set(readComposeBlocks("environment:", 4));
const composeBuildArgNames = new Set(readComposeBlocks("args:", 6));
const dockerfileArgNames = new Set(readDockerfileArgs());
const schemaReferencedNames = readSchemaReferencedNames();

const issues: string[] = [];

for (const item of schemaItems) {
  if (!item.hasExplicitSensitivity) {
    issues.push(`${item.name} does not declare @sensitive or @public in .env.schema.`);
  }
}

for (const item of schemaItems) {
  if (item.name.startsWith("VITE_") && item.isSensitive) {
    issues.push(
      `${item.name} is @sensitive but VITE_ values are inlined into the public website bundle.`
    );
  }
}

for (const name of sorted(explicitSourceNames)) {
  if (outOfContractNames.has(name) || name.startsWith("VITE_")) {
    continue;
  }

  if (!deliverableNames.has(name)) {
    issues.push(`${name} is read by the source but is not a deliverable .env.schema item.`);
  } else if (!(composeEnvNames.has(name) || notDeliveredNames.has(name))) {
    issues.push(
      `${name} is read by the source but is not delivered in any compose \`environment:\` block.`
    );
  }
}

for (const name of sorted(composeEnvNames)) {
  if (platformLiteralNames.has(name)) {
    continue;
  }

  if (!deliverableNames.has(name)) {
    issues.push(`${name} is delivered by compose but is not a deliverable .env.schema item.`);
  }

  if (!isMentionedAnywhere(name)) {
    issues.push(`${name} is delivered by compose but is not read anywhere in the repository.`);
  }
}

for (const item of schemaItems) {
  if (item.isInternal || varlockBuiltins.has(item.name) || !deliverableNames.has(item.name)) {
    continue;
  }

  if (!(
    isMentionedAnywhere(item.name) ||
    schemaReferencedNames.has(item.name) ||
    composeEnvNames.has(item.name) ||
    composeBuildArgNames.has(item.name)
  )) {
    issues.push(`${item.name} is declared in .env.schema but nothing reads or delivers it.`);
  }
}

// WARNING: Docker silently ignores a build argument the Dockerfile doesn't declare.
for (const name of sorted(composeBuildArgNames)) {
  if (!dockerfileArgNames.has(name)) {
    issues.push(
      `${name} is passed as a compose build argument but is not declared as an ARG in Dockerfile (Docker would silently discard it).`
    );
  }

  if (!deliverableNames.has(name)) {
    issues.push(
      `${name} is passed as a compose build argument but is not a deliverable .env.schema item.`
    );
  }
}

for (const name of sorted(dockerfileArgNames)) {
  if (!composeBuildArgNames.has(name)) {
    issues.push(`${name} is declared as an ARG in Dockerfile but is never passed by compose.`);
  }
}

if (issues.length > 0) {
  console.error("Environment contract is out of sync:");
  for (const issue of issues) {
    console.error(`- ${issue}`);
  }
  process.exit(1);
}

console.log(
  `Environment contract is in sync (${deliverableNames.size} deliverable schema variables, ${explicitSourceNames.size} read directly by the source, ${composeEnvNames.size} delivered by compose, ${dockerfileArgNames.size} build arguments).`
);
