import { expect, test } from "bun:test";

import { TmterminalError, type Trademark, type TrademarkSearchPage } from "@tmterminal/http-client";

import { type CliClient, type CliDependencies, runCli } from "../src/run.ts";

const token = `mbk_v1.${btoa(
  JSON.stringify({ clientId: "client.access", clientSecret: "a".repeat(64) })
)
  .replaceAll("+", "-")
  .replaceAll("/", "_")
  .replace(/[=]+$/, "")}`;
const trademark = {
  classes: [{ internationalCode: "025", statusCode: "6", statusDate: "2010-04-08" }],
  goodsServices: [{ text: "pistols", typeCode: "GS0091" }],
  legalDisclaimer:
    "Trademark data is informational, not legal advice. Verify critical decisions with the USPTO or qualified counsel.",
  mark: {
    filingDate: "1920-09-25",
    markDrawingCode: "3",
    registrationDate: "1921-09-20",
    registrationNumber: "0146682",
    serialNumber: "60146682",
    sourceTransactionDate: "2016-03-16",
    status: "dead",
    statusCode: "626",
    statusDate: "2005-10-11",
    wordMark: "MACHINE-PISTOL",
  },
  owners: [{ entryNumber: "1", partyName: "AUTO ORDNANCE CORPORATION", partyType: "10" }],
  provenance: {
    contributors: [],
    versions: {
      authorityPolicy: "uspto-authority-v1",
      normalization: "uspto-normalization-v1",
      projection: "uspto-projection-v2",
      sourceProfile: "uspto-application-xml-v2.0-v1",
    },
  },
  statusEvents: [],
  type: "design",
} satisfies Trademark;

const searchPage = {
  items: [
    {
      goodsServicesExcerpt: "shirts",
      internationalClasses: ["025"],
      match: "partial",
      owner: "TERMINAL GOODS LLC",
      registrationNumber: "7000001",
      respelling: null,
      serialNumber: "70000001",
      sourceTransactionDate: "2026-07-10",
      status: "dead",
      statusDate: "2026-07-09",
      type: "design",
      wordMark: "TERMINAL CLUB",
    },
  ],
  limit: 25,
  liveMatchCounts: { exact: 0, partial: 1 },
  meta: { dataVersion: "7" },
  offset: 0,
  total: 1,
} satisfies TrademarkSearchPage;

type ClientFactory = (options: { apiKey: string; baseUrl: string }) => CliClient;

function dependencies(
  overrides: Partial<Omit<CliDependencies, "createClient">> & {
    createClient?: ClientFactory;
  } = {}
): CliDependencies {
  return {
    createClient: () => {
      throw new Error("Unexpected HTTP client");
    },
    env: {},
    keychain: {
      clear: () => Promise.resolve(),
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(),
    },
    promptSecret: () => Promise.reject(new Error("Unexpected interactive prompt")),
    stdin: "",
    version: "1.0.0",
    ...overrides,
  };
}

function json(result: Awaited<ReturnType<typeof runCli>>) {
  return JSON.parse(result.stdout || result.stderr);
}

function asClient(value: unknown) {
  return value as CliClient;
}

test("no command, --help, help search, and --version are human-readable successes", async () => {
  const root = await runCli([], dependencies());
  const help = await runCli(["--help"], dependencies());
  const searchHelp = await runCli(["help", "search"], dependencies());
  const version = await runCli(["--version"], dependencies());

  expect(root).toEqual(help);
  expect(root.exitCode).toBe(0);
  expect(root.stdout).toContain("Usage: tt [options] [command]");
  expect(root.stdout).toContain("search [options] <query>");
  expect(searchHelp.stdout).toContain("Usage: tt search [options] <query>");
  expect(version).toEqual({ exitCode: 0, stderr: "", stdout: "1.0.0\n" });
});

test("unknown commands return one JSON error on stderr", async () => {
  const result = await runCli(["marks", "search", "terminal"], dependencies());

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(json(result)).toMatchObject({
    error: { code: "BAD_REQUEST", message: expect.stringContaining("unknown command 'marks'") },
    ok: false,
  });
});

test("the seller command inventory excludes internal match, list, and status operations", async () => {
  const commands = ["match", "list", "status"];
  const results = await Promise.all(commands.map((command) => runCli([command], dependencies())));

  for (const [index, result] of results.entries()) {
    const command = commands[index];
    expect(result.exitCode).toBe(1);
    expect(json(result)).toMatchObject({
      error: {
        code: "BAD_REQUEST",
        message: expect.stringContaining(`unknown command '${command}'`),
      },
      ok: false,
    });
  }
});

test("auth set stores stdin in the shared Keychain entry without echoing it", async () => {
  const stored: string[] = [];
  const result = await runCli(
    ["auth", "set", "--stdin", "--base-url", "https://EXAMPLE.com:443/"],
    dependencies({
      keychain: {
        clear: () => Promise.resolve(),
        get: () => Promise.resolve(null),
        set: (value) => {
          stored.push(value);
          return Promise.resolve();
        },
      },
      stdin: `${token}\n`,
    })
  );

  expect(stored).toEqual([token]);
  expect(json(result)).toEqual({ data: { origin: "https://example.com" }, ok: true });
  expect(result.stdout).not.toContain(token);
});

test("auth set prompts for a hidden API key when stdin is not selected", async () => {
  const stored: string[] = [];
  let prompts = 0;
  const result = await runCli(
    ["auth", "set"],
    dependencies({
      keychain: {
        clear: () => Promise.resolve(),
        get: () => Promise.resolve(null),
        set: (value) => {
          stored.push(value);
          return Promise.resolve();
        },
      },
      promptSecret: () => {
        prompts += 1;
        return Promise.resolve(token);
      },
    })
  );

  expect(prompts).toBe(1);
  expect(stored).toEqual([token]);
  expect(json(result)).toEqual({
    data: { origin: "https://tmterminal-api.merchbase.co" },
    ok: true,
  });
});

test("global origin overrides environment origin", async () => {
  const clients: Array<{ apiKey: string; baseUrl: string }> = [];
  const result = await runCli(
    ["--base-url", "https://explicit.example", "auth", "status"],
    dependencies({
      createClient: (options) => {
        clients.push(options);
        return asClient({
          account: {
            get: () =>
              Promise.resolve({
                accountId: "account-1",
                credential: { type: "api-key" },
              }),
          },
        });
      },
      env: {
        MERCHBASE_API_KEY: token,
        TMTERMINAL_BASE_URL: "https://environment.example",
      },
    })
  );

  expect(clients).toEqual([{ apiKey: token, baseUrl: "https://explicit.example" }]);
  expect(json(result).data).toMatchObject({
    credentialSource: "environment",
    origin: "https://explicit.example",
  });
});

test("auth status uses the shared Keychain credential", async () => {
  let reads = 0;
  const result = await runCli(
    ["auth", "status"],
    dependencies({
      createClient: () =>
        asClient({
          account: {
            get: () =>
              Promise.resolve({
                accountId: "account-2",
                credential: { type: "api-key" },
              }),
          },
        }),
      env: { TMTERMINAL_BASE_URL: "https://service.example/" },
      keychain: {
        clear: () => Promise.resolve(),
        get: () => {
          reads += 1;
          return Promise.resolve(token);
        },
        set: () => Promise.resolve(),
      },
    })
  );

  expect(reads).toBe(1);
  expect(json(result).data.credentialSource).toBe("keychain");
});

test("auth clear removes the shared Keychain credential", async () => {
  let cleared = 0;
  const result = await runCli(
    ["auth", "clear"],
    dependencies({
      env: { TMTERMINAL_BASE_URL: "https://SERVICE.example:443/" },
      keychain: {
        clear: () => {
          cleared += 1;
          return Promise.resolve();
        },
        get: () => Promise.resolve(null),
        set: () => Promise.resolve(),
      },
    })
  );

  expect(cleared).toBe(1);
  expect(json(result)).toEqual({ data: { origin: "https://service.example" }, ok: true });
});

test("get selects exact serial and registration identities", async () => {
  const inputs: unknown[] = [];
  const client = asClient({
    trademarks: {
      get: (input: unknown) => {
        inputs.push(input);
        return Promise.resolve(trademark);
      },
    },
  });

  const serial = await runCli(
    ["get", "--serial", "60146682"],
    authenticated(() => client)
  );
  const registration = await runCli(
    ["get", "--registration", "0146682"],
    authenticated(() => client)
  );

  expect(inputs).toEqual([{ serialNumber: "60146682" }, { registrationNumber: "0146682" }]);
  expect(json(serial)).toEqual({ data: trademark, ok: true });
  expect(json(registration)).toEqual({ data: trademark, ok: true });
});

test("get rejects missing, ambiguous, and malformed identities before HTTP", async () => {
  const missing = await runCli(["get"], dependencies());
  const ambiguous = await runCli(
    ["get", "--serial", "60146682", "--registration", "0146682"],
    dependencies()
  );
  const malformed = await runCli(["get", "--serial", "6014668"], dependencies());

  expect(json(missing).error.message).toBe("Supply exactly one of --serial or --registration");
  expect(json(ambiguous).error.message).toBe("Supply exactly one of --serial or --registration");
  expect(json(malformed).error.message).toBe("Serial number must be exactly 8 digits");
});

test("search maps Multi filters and stable continuation fields", async () => {
  const inputs: unknown[] = [];
  const result = await runCli(
    [
      "search",
      "Terminal %",
      "--match",
      "partial",
      "--status",
      "dead",
      "--type",
      "design",
      "--registered",
      "yes",
      "--sort",
      "newest-activity",
      "--offset",
      "25",
      "--data-version",
      "7",
    ],
    authenticated(() =>
      asClient({
        trademarks: {
          search: (input: unknown) => {
            inputs.push(input);
            return Promise.resolve(searchPage);
          },
        },
      })
    )
  );

  expect(inputs).toEqual([
    {
      expectedDataVersion: "7",
      limit: 25,
      match: "partial",
      mode: "multi",
      offset: 25,
      query: "Terminal %",
      registered: "yes",
      singular: false,
      sort: "newest-activity",
      status: "dead",
      type: "design",
    },
  ]);
  expect(json(result)).toEqual({ data: searchPage, ok: true });
});

test("search maps Split with singular and Wildcard without Multi-only match", async () => {
  const inputs: unknown[] = [];
  const createClient = () =>
    asClient({
      trademarks: {
        search: (input: unknown) => {
          inputs.push(input);
          return Promise.resolve(searchPage);
        },
      },
    });

  await runCli(
    ["search", "terminal clubs", "--mode", "split", "--singular"],
    authenticated(createClient)
  );
  await runCli(["search", "terminal*", "--mode", "wildcard"], authenticated(createClient));

  expect(inputs).toEqual([
    {
      limit: 25,
      mode: "split",
      offset: 0,
      query: "terminal clubs",
      registered: "all",
      singular: true,
      sort: "relevance",
      status: "all",
      type: "all",
    },
    {
      limit: 25,
      mode: "wildcard",
      offset: 0,
      query: "terminal*",
      registered: "all",
      sort: "relevance",
      status: "all",
      type: "all",
    },
  ]);
});

test("search rejects mode-specific flags and unsafe continuations before HTTP", async () => {
  const splitMatch = await runCli(
    ["search", "terminal", "--mode", "split", "--match", "exact"],
    dependencies()
  );
  const unsafeWildcard = await runCli(["search", "*a*b*", "--mode", "wildcard"], dependencies());
  const singularWildcard = await runCli(
    ["search", "terminal*", "--mode", "wildcard", "--singular"],
    dependencies()
  );
  const missingVersion = await runCli(["search", "terminal", "--offset", "25"], dependencies());

  expect(json(splitMatch).error.message).toBe("--match is valid only for Multi search");
  expect(json(unsafeWildcard).error.message).toContain("at least three consecutive");
  expect(json(singularWildcard).error.message).toBe(
    "--singular is valid only for Multi and Split search"
  );
  expect(json(missingVersion).error.message).toContain("--data-version is required");
});

test("screen accepts explicit text or stdin and returns only unique matching trademarks", async () => {
  const inputs: unknown[] = [];
  const data = { meta: { dataVersion: "7" }, trademarks: [searchPage.items[0]] };
  const createClient = () =>
    asClient({
      trademarks: {
        screen: (input: unknown) => {
          inputs.push(input);
          return Promise.resolve(data);
        },
      },
    });
  const stdin = "first terminal\nsecond terminal\n";

  const explicit = await runCli(
    ["screen", "--text", "🐢 Cafe\u0301", "--type", "text"],
    authenticated(createClient)
  );
  await runCli(["screen", "--stdin", "--no-singular"], authenticated(createClient, { stdin }));

  await runCli(
    ["screen", "--text", "Kitten Nuggets", "--text", "Milk And Cookies"],
    authenticated(createClient)
  );
  const both = await runCli(
    ["screen", "--text", "shirt", "--stdin"],
    authenticated(createClient, { stdin })
  );

  expect(inputs).toEqual([
    { singular: true, text: "🐢 Cafe\u0301", type: "text" },
    { singular: false, text: stdin, type: "all" },
    {
      singular: true,
      texts: [
        { id: "1", text: "Kitten Nuggets" },
        { id: "2", text: "Milk And Cookies" },
      ],
      type: "all",
    },
  ]);
  expect(json(explicit)).toEqual({ data, ok: true });
  expect(json(both).error.message).toBe("Supply --text or --stdin, not both");
});

test("bulk-check counts phrases from flags or stdin lines", async () => {
  const inputs: unknown[] = [];
  const data = { meta: { dataVersion: "7" }, queries: [] };
  const createClient = () =>
    asClient({
      trademarks: {
        bulkCheck: (input: unknown) => {
          inputs.push(input);
          return Promise.resolve(data);
        },
      },
    });

  const flagged = await runCli(
    ["bulk-check", "--phrase", "Kitten Nuggets", "--phrase", "Ocean Supply", "--type", "text"],
    authenticated(createClient)
  );
  await runCli(
    ["bulk-check", "--stdin", "--no-singular"],
    authenticated(createClient, { stdin: "Kitten Nuggets\r\n\n  Ocean Supply  \n" })
  );
  const empty = await runCli(
    ["bulk-check", "--stdin"],
    authenticated(createClient, { stdin: "\n \n" })
  );

  expect(inputs).toEqual([
    {
      queries: [
        { id: "line-1", query: "Kitten Nuggets" },
        { id: "line-2", query: "Ocean Supply" },
      ],
      singular: true,
      type: "text",
    },
    {
      queries: [
        { id: "line-1", query: "Kitten Nuggets" },
        { id: "line-2", query: "Ocean Supply" },
      ],
      singular: false,
      type: "all",
    },
  ]);
  expect(json(flagged)).toEqual({ data, ok: true });
  expect(json(empty).error.message).toBe("Bulk check takes between 1 and 100 phrases");
});

test("typed remote errors preserve code and message on stderr", async () => {
  const notFound = new TmterminalError("Trademark not found", {
    code: "NOT_FOUND",
    status: 404,
  });
  const result = await runCli(
    ["get", "--serial", "99999999"],
    authenticated(() =>
      asClient({
        trademarks: { get: () => Promise.reject(notFound) },
      })
    )
  );

  expect(result.stdout).toBe("");
  expect(json(result)).toEqual({
    error: { code: "NOT_FOUND", details: {}, message: "Trademark not found" },
    ok: false,
  });
});

function authenticated(
  createClient: ClientFactory,
  overrides: Partial<Omit<CliDependencies, "createClient">> = {}
) {
  return dependencies({ createClient, env: { MERCHBASE_API_KEY: token }, ...overrides });
}
