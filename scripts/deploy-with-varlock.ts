import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

import { pruneDeployImages } from "./prune-deploy-images.ts";

const bootstrapName = "DEPLOY_AGENT_PRODUCTION_OP_TOKEN";
const operatorIdentity = "op://Automation/Production Varlock - Mac Mini/credential";
const projectName = "tmterminal";
const varlockVersion = "1.16.1";

const dryRun = process.argv.includes("--dry-run");

// WARNING: a leftover .env beats the schema, and one bad value in it makes every op() lookup fail to authenticate.
if (existsSync(".env")) {
  console.error(
    "A .env file exists in the deploy checkout. Varlock loads it at higher precedence than .env.schema, " +
      "which silently overrides resolved values and breaks op() resolution. Remove it before deploying — " +
      "every value it held now lives in 1Password."
  );
  process.exit(1);
}

const environment: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: [join(process.cwd(), "node_modules", ".bin"), process.env.PATH ?? ""].join(delimiter),
  // WARNING: outside CI Varlock assumes `development`, which would give production the development credentials.
  VARLOCK_ENV: "production",
};

// WARNING: macOS's own curl still trusts the revoked eMudhra roots (SEC-47).
const homebrewCaBundle = "/opt/homebrew/etc/ca-certificates/cert.pem";
if (!environment.CURL_CA_BUNDLE && existsSync(homebrewCaBundle)) {
  environment.CURL_CA_BUNDLE = homebrewCaBundle;
}

if (!process.env[bootstrapName]) {
  const reexec = spawnSync(
    "op",
    ["run", "--", "bun", process.argv[1] ?? "", ...process.argv.slice(2)],
    {
      env: { ...environment, [bootstrapName]: operatorIdentity },
      stdio: "inherit",
    }
  );
  process.exit(reexec.status ?? 1);
}

const run = (command: string, args: string[], env = environment) =>
  spawnSync(command, args, { env, stdio: "inherit" });

const capture = (command: string, args: string[], env = environment) => {
  const result = spawnSync(command, args, { encoding: "utf8", env });
  return result.status === 0 ? (result.stdout ?? "").trim() : "";
};

const varlockRun = (args: string[], env = environment) =>
  run("bunx", [`varlock@${varlockVersion}`, "run", "--", ...args], env);

// WARNING: the shared workflow moves HEAD but not origin/main, and its GITHUB_SHA is a different commit.
const fetched = run("git", ["fetch", "origin", "main"]);
if (fetched.status !== 0) {
  console.error("Refusing to deploy: could not fetch origin/main.");
  process.exit(fetched.status ?? 1);
}
const head = capture("git", ["rev-parse", "HEAD"]);
const revision = capture("./scripts/deployment-revision", [head]);
if (!revision) {
  console.error("Refusing to deploy: the checkout failed the exact-revision gate.");
  process.exit(1);
}
environment.TMTERMINAL_REVISION = revision;

// WARNING: `varlock run` strips the install tokens, and with no node_modules a bare `bunx varlock` fetches the newest release.
const buildCommand =
  `VARLOCK_SPEC="varlock@${varlockVersion}" . ./scripts/install-tokens; ` +
  `exec docker compose --project-name ${projectName} `;

const composeArgs = ["--project-name", projectName];

if (dryRun) {
  const rendered = spawnSync(
    "bunx",
    [
      `varlock@${varlockVersion}`,
      "run",
      "--include-internal",
      "--",
      "sh",
      "-c",
      `${buildCommand}config`,
    ],
    { encoding: "utf8", env: environment }
  );

  if (rendered.status !== 0) {
    console.error("Dry run failed to render the Compose configuration.");
    console.error(rendered.stderr ?? "");
    process.exit(rendered.status ?? 1);
  }

  // WARNING: the rendered document holds resolved secrets. Report only its shape.
  const services = [...(rendered.stdout ?? "").matchAll(/^ {2}([a-z][a-z0-9-]*):$/gmu)].map(
    (match) => match[1]
  );
  console.log(
    `Dry run OK: schema resolved at revision ${revision} and Compose rendered ${services.length} services (${services.join(", ")}).`
  );
  process.exit(0);
}

console.log(`Deploying revision ${revision}.`);
console.log("Building images.");

const build = spawnSync(
  "bunx",
  [
    `varlock@${varlockVersion}`,
    "run",
    "--include-internal",
    "--",
    "sh",
    "-c",
    `${buildCommand}build`,
  ],
  { env: environment, stdio: "inherit" }
);
if (build.status !== 0) {
  console.error("Image build failed; deploy not attempted.");
  process.exit(build.status ?? 1);
}

const step = (label: string, args: string[]) => {
  const result = varlockRun(args);
  if (result.status !== 0) {
    console.error(`${label} failed.`);
    process.exit(result.status ?? 1);
  }
};

step("Stopping the API and worker", ["docker", "compose", ...composeArgs, "stop", "api", "worker"]);
step("Starting the database", [
  "docker",
  "compose",
  ...composeArgs,
  "up",
  "--detach",
  "--wait",
  "database",
]);
step("Applying migrations", ["docker", "compose", ...composeArgs, "run", "--rm", "migrate"]);
step("Starting the stack", [
  "docker",
  "compose",
  ...composeArgs,
  "up",
  "--detach",
  "--remove-orphans",
  "--wait",
]);

varlockRun(["docker", "compose", ...composeArgs, "ps"]);

step("Deployment smoke", ["./scripts/deployment-smoke"]);

const verified = spawnSync("bun", ["scripts/verify-deployed-secrets.ts"], {
  env: environment,
  stdio: "inherit",
});

// WARNING: dangling images only. The volumes hold the only copy of the database.
spawnSync("docker", ["image", "prune", "-f"], {
  env: environment,
  stdio: "inherit",
});

if (verified.status === 0) {
  pruneDeployImages(["tmterminal-core", "tmterminal-web"], /^[0-9a-f]{40}$/u);
}

process.exit(verified.status ?? 1);
