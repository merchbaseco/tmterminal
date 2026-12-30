import { expect, test } from "bun:test";

import {
  type Docker,
  planPrune,
  pruneDeployImages,
  type TaggedImage,
} from "./prune-deploy-images.ts";

const sha = (char: string) => char.repeat(40);
const image = (tag: string, id: string, created: string): TaggedImage => ({
  ref: `tmterminal-core:${tag}`,
  tag,
  id,
  created,
});

test("keeps every in-use image plus the newest idle one", () => {
  const images = [
    image(sha("a"), "id-a", "2026-11-18T00:00:00Z"),
    image(sha("b"), "id-b", "2026-12-24T00:00:00Z"),
    image(sha("c"), "id-c", "2026-12-25T00:00:00Z"),
    image(sha("d"), "id-d", "2026-12-17T00:00:00Z"),
  ];
  const plan = planPrune(images, new Set(["id-c"]), /^[0-9a-f]{40}$/u);
  expect(plan.keep.map((kept) => kept.id)).toEqual(["id-c", "id-b"]);
  expect(plan.remove.map((removed) => removed.id).toSorted()).toEqual(["id-a", "id-d"]);
});

test("after a rollback to an older build, the newer idle build is the one kept", () => {
  const images = [
    image(sha("a"), "id-a", "2026-12-01T00:00:00Z"),
    image(sha("b"), "id-b", "2026-12-10T00:00:00Z"),
    image(sha("c"), "id-c", "2026-12-20T00:00:00Z"),
  ];
  const plan = planPrune(images, new Set(["id-a"]), /^[0-9a-f]{40}$/u);
  expect(plan.keep.map((kept) => kept.id)).toEqual(["id-a", "id-c"]);
  expect(plan.remove.map((removed) => removed.id)).toEqual(["id-b"]);
});

test("never touches tags outside the pattern or images any container uses", () => {
  const images = [
    image("development", "id-dev", "2026-01-01T00:00:00Z"),
    image(sha("a"), "id-a", "2026-01-01T00:00:00Z"),
    image(sha("b"), "id-b", "2026-02-01T00:00:00Z"),
    image(sha("c"), "id-c", "2026-03-01T00:00:00Z"),
  ];
  const plan = planPrune(images, new Set(["id-a", "id-b"]), /^[0-9a-f]{40}$/u);
  expect(plan.remove).toEqual([]);
  expect(plan.keep.map((kept) => kept.id)).toEqual(["id-a", "id-b", "id-c"]);
});

test("removes by tag without --force and skips when containers cannot be listed", () => {
  const calls: string[][] = [];
  const docker: Docker = (args) => {
    calls.push(args);
    if (args[0] === "ps") return { status: 0, stdout: "container-1\n" };
    if (args[0] === "inspect") return { status: 0, stdout: "id-c\n" };
    if (args[1] === "ls")
      return {
        status: 0,
        stdout: `tmterminal-core:${sha("a")}\ntmterminal-core:${sha("b")}\ntmterminal-core:${sha("c")}\n`,
      };
    if (args[1] === "inspect")
      return {
        status: 0,
        stdout: "id-a|2026-11-01T00:00:00Z\nid-b|2026-12-01T00:00:00Z\nid-c|2026-12-20T00:00:00Z\n",
      };
    return { status: 0, stdout: "" };
  };
  pruneDeployImages(["tmterminal-core"], /^[0-9a-f]{40}$/u, docker, () => {});
  const removals = calls.filter((args) => args[1] === "rm");
  expect(removals).toEqual([["image", "rm", `tmterminal-core:${sha("a")}`]]);
  expect(calls.flat()).not.toContain("--force");

  const failing: string[][] = [];
  pruneDeployImages(
    ["tmterminal-core"],
    /^[0-9a-f]{40}$/u,
    (args) => {
      failing.push(args);
      return { status: 1, stdout: "" };
    },
    () => {}
  );
  expect(failing.filter((args) => args[1] === "rm")).toEqual([]);
});
