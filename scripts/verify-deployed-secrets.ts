import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

// WARNING: a delivered value can span lines, so read Docker's JSON, and never print anything after the `=`.
const apiContainer = "tmterminal-api-1";
const workerContainer = "tmterminal-worker-1";

const notDeliveredToApi = new Map([
  [
    "TMTERMINAL_DATABASE_PASSWORD",
    "composed into TMTERMINAL_DATABASE_URL; the database container receives it as POSTGRES_PASSWORD",
  ],
  [
    "TMTERMINAL_USPTO_API_KEY",
    "read only by the worker, which ingests from the USPTO Open Data Portal",
  ],
]);

const requiredOnWorker = new Set(["TMTERMINAL_DATABASE_URL", "TMTERMINAL_USPTO_API_KEY"]);

const imageProvidedNames = new Set([
  "BUN_INSTALL_BIN",
  "BUN_RUNTIME_TRANSPILER_CACHE_PATH",
  "HOME",
  "HOSTNAME",
  "NODE_ENV",
  "PATH",
  "TERM",
]);

const schemaItemPattern = /^([A-Z][A-Z0-9_]*)=/u;

const schema = readFileSync(".env.schema", "utf8");
const declared = new Set<string>();
const sensitive = new Set<string>();
const requiredInProduction = new Set<string>();

let decorators = "";
for (const line of schema.split("\n")) {
  if (line.startsWith("#")) {
    decorators += ` ${line}`;
    continue;
  }

  const item = schemaItemPattern.exec(line);
  if (item) {
    const [, name] = item;
    if (!decorators.includes("@internal")) {
      declared.add(name);
      if (decorators.includes("@sensitive")) {
        sensitive.add(name);
        if (
          / @required(\s|$)/u.test(decorators) ||
          decorators.includes("@required=forEnv(production")
        ) {
          requiredInProduction.add(name);
        }
      }
    }
  }

  decorators = "";
}

const deliveredNamesFor = (container: string): string[] => {
  const inspected = spawnSync(
    "docker",
    ["inspect", container, "--format", "{{json .Config.Env}}"],
    {
      encoding: "utf8",
      env: process.env,
    }
  );

  if (inspected.status !== 0) {
    console.error(`Unable to inspect the ${container} container.`);
    console.error(inspected.stderr ?? "");
    process.exit(1);
  }

  let entries: string[];
  try {
    entries = JSON.parse(inspected.stdout ?? "[]");
  } catch {
    console.error(`Could not parse the environment of ${container}.`);
    process.exit(1);
  }

  return entries
    .map((entry) => entry.slice(0, entry.indexOf("=")))
    .filter((name) => name.length > 0 && !imageProvidedNames.has(name));
};

const failures: string[] = [];
const summaries: string[] = [];

for (const container of [apiContainer, workerContainer]) {
  const deliveredNames = deliveredNamesFor(container);

  for (const name of deliveredNames) {
    if (!declared.has(name)) {
      failures.push(
        `${container}: delivered variable ${name} is not a deliverable .env.schema item (stale name?).`
      );
    }
  }

  const deliveredSensitive = deliveredNames.filter((name) => sensitive.has(name)).length;
  summaries.push(
    `${container}: ${deliveredNames.length} variables (${deliveredSensitive} sensitive)`
  );

  const expected =
    container === apiContainer
      ? [...requiredInProduction].filter((name) => !notDeliveredToApi.has(name))
      : [...requiredOnWorker];

  for (const name of expected.sort()) {
    if (!deliveredNames.includes(name)) {
      failures.push(
        `${container}: production-required sensitive item ${name} never reached the container.`
      );
    }
  }
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(failure);
  }
  process.exit(1);
}

console.log(
  `Delivered environment matches the schema — ${summaries.join("; ")}; ${requiredInProduction.size} production-required items checked against their expected containers.`
);
