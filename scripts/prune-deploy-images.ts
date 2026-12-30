import { spawnSync } from "node:child_process";

export type TaggedImage = { ref: string; tag: string; id: string; created: string };

export type PrunePlan = { keep: TaggedImage[]; remove: TaggedImage[] };

export type Docker = (args: string[]) => { status: number | null; stdout: string };

const realDocker: Docker = (args) => {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return { status: result.status, stdout: result.stdout ?? "" };
};

export function planPrune(
  images: TaggedImage[],
  inUseIds: Set<string>,
  tagPattern: RegExp,
  rollbacks = 1
): PrunePlan {
  const candidates = images.filter((image) => tagPattern.test(image.tag));
  const keep = candidates.filter((image) => inUseIds.has(image.id));
  const idle = [...candidates.filter((image) => !inUseIds.has(image.id))].sort(
    (a, b) => Date.parse(b.created) - Date.parse(a.created)
  );
  return { keep: [...keep, ...idle.slice(0, rollbacks)], remove: idle.slice(rollbacks) };
}

function lines(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function readImages(repository: string, docker: Docker = realDocker): TaggedImage[] | null {
  const listed = docker(["image", "ls", "--format", "{{.Repository}}:{{.Tag}}", repository]);
  if (listed.status !== 0) return null;
  const refs = lines(listed.stdout).filter((ref) => !ref.endsWith(":<none>"));
  if (refs.length === 0) return [];
  const inspected = docker(["image", "inspect", "--format", "{{.Id}}|{{.Created}}", ...refs]);
  if (inspected.status !== 0) return null;
  const rows = lines(inspected.stdout);
  if (rows.length !== refs.length) return null;
  return refs.map((ref, index) => {
    const [id = "", created = ""] = (rows[index] ?? "").split("|");
    return { ref, tag: ref.slice(repository.length + 1), id, created };
  });
}

export function readInUseImageIds(docker: Docker = realDocker): Set<string> | null {
  const containers = docker(["ps", "--all", "--quiet", "--no-trunc"]);
  if (containers.status !== 0) return null;
  const ids = lines(containers.stdout);
  if (ids.length === 0) return new Set();
  const inspected = docker(["inspect", "--format", "{{.Image}}", ...ids]);
  if (inspected.status !== 0) return null;
  return new Set(lines(inspected.stdout));
}

// WARNING: never add --force. Without it Docker refuses to remove an image any container still uses.
export function pruneDeployImages(
  repositories: string[],
  tagPattern: RegExp,
  docker: Docker = realDocker,
  log: (line: string) => void = console.log
) {
  const inUse = readInUseImageIds(docker);
  if (inUse === null) {
    log("Image retention skipped: could not list containers.");
    return;
  }
  for (const repository of repositories) {
    const images = readImages(repository, docker);
    if (images === null) {
      log(`Image retention skipped for ${repository}: could not list its images.`);
      continue;
    }
    const plan = planPrune(images, inUse, tagPattern);
    log(
      `Image retention for ${repository}: keeping ${plan.keep.map((image) => image.tag).join(", ") || "nothing"}.`
    );
    for (const image of plan.remove) {
      const removed = docker(["image", "rm", image.ref]);
      log(
        removed.status === 0
          ? `Removed ${image.ref}.`
          : `Could not remove ${image.ref}; left in place.`
      );
    }
  }
}
