import { normalizeManifest } from "./gate-manifest.ts";
import type { Gate, GateManifest } from "./gate-manifest.ts";

export type IsolationProfile = "plain-v1" | "typescript-backend-v1" | "go-backend-v1";

export function isolationProfile(value: unknown): IsolationProfile {
  if (value === undefined) return "plain-v1";
  if (value === "plain-v1" || value === "typescript-backend-v1" || value === "go-backend-v1") return value;
  throw new Error("Unsupported isolation profile");
}

export function isolatedManifest(input: unknown): GateManifest {
  const manifest = normalizeManifest(input);
  for (const gate of manifest.gates) {
    if (gate.argv.length > 128 || gate.argv.some((arg) => arg.length > 4096) ||
        !/^(?:\/[A-Za-z0-9_./-]+|[A-Za-z0-9_][A-Za-z0-9_.-]*)(?![\s\S])/.test(gate.argv[0])) {
      throw new Error("Unsupported isolated gate argv");
    }
  }
  return manifest;
}

export function isolatedContainerArgs(image: string, root: string, name: string,
    uid: number, gid: number, gate: Gate, profileInput: unknown = undefined): string[] {
  const profile = isolationProfile(profileInput);
  if (!/^sha256:[0-9a-f]{64}(?![\s\S])/.test(image)) throw new Error("Expected immutable local image ID");
  if (!/^mach-gate-[0-9a-f-]{36}(?![\s\S])/.test(name) ||
      !root.startsWith("/") || /[,\r\n"\0]/.test(root) ||
      !Number.isSafeInteger(uid) || uid <= 0 || !Number.isSafeInteger(gid) || gid <= 0) {
    throw new Error("Invalid isolated container identity or mount");
  }
  const workdir = gate.cwd === "." ? "/work" : "/work/" + gate.cwd;
  // These are fixed, reviewed prerequisites, not commands read from the
  // candidate. Keep the exact required gate argv and per-gate timeout.
  const copy = 'umask 077; cp -R /snapshot/. /work/ && ';
  const enter = 'cd "$1" && shift && ';
  let bootstrap = copy + enter + 'exec "$@"';
  const extraEnv: string[] = [];
  if (profile !== "plain-v1" && gate.cwd !== ".") throw new Error("Backend isolation profiles require root gate cwd");
  if (profile === "typescript-backend-v1") {
    if (gate.argv[0] !== "bun") throw new Error("TypeScript profile requires reviewed Bun gate");
    const nodeTest = gate.id === "test-node";
    if (nodeTest !== (gate.argv.length === 3 && gate.argv[1] === "run" && gate.argv[2] === "test:node")) {
      throw new Error("Unexpected Node test gate identity");
    }
    bootstrap = 'if ! cmp -s /snapshot/package.json /opt/mach-deps/package.json || ! cmp -s /snapshot/bun.lock /opt/mach-deps/bun.lock || test -e /snapshot/node_modules; then echo "offline dependency inputs mismatch" >&2; exit 1; fi; ' +
      copy + 'ln -s /opt/mach-deps/node_modules /work/node_modules && ' + enter +
      (nodeTest ? 'bun run build && ' : '') + 'exec "$@"';
  } else if (profile === "go-backend-v1") {
    if (gate.argv[0] !== "go") throw new Error("Go profile requires reviewed native Go gate");
    extraEnv.push("--env", "CGO_ENABLED=0", "--env", "GOWORK=off", "--env", "GOPATH=/tmp/go",
      "--env", "GOMODCACHE=/tmp/go/pkg/mod", "--env", "GOCACHE=/tmp/go-build", "--env", "GOENV=off");
  }
  return [
    "create", "--name", name, "--pull", "never", "--network", "none",
    "--ipc", "private", "--cap-drop", "ALL", "--security-opt", "no-new-privileges=true",
    "--read-only", "--user", uid + ":" + gid, "--pids-limit", "128",
    "--memory", "2g", "--memory-swap", "2g", "--cpus", "2",
    "--ulimit", "nofile=1024:1024", "--ulimit", "core=0:0",
    "--restart", "no", "--no-healthcheck", "--log-driver", "none", "--init",
    "--mount", "type=bind,src=" + root + ",dst=/snapshot,readonly,bind-propagation=rprivate",
    "--tmpfs", "/work:rw,nosuid,nodev,exec,size=512m,mode=0700,uid=" + uid + ",gid=" + gid,
    "--tmpfs", "/tmp:rw,nosuid,nodev,exec,size=512m,mode=0700,uid=" + uid + ",gid=" + gid,
    "--env", "PATH=/usr/local/go/bin:/usr/local/bin:/usr/bin:/bin",
    "--env", "HOME=/tmp", "--env", "TMPDIR=/tmp", "--env", "CI=1",
    "--env", "GOTOOLCHAIN=local", "--env", "GOPROXY=off",
    ...extraEnv, "--entrypoint", "/bin/sh", "--workdir", "/", image, "-c", bootstrap,
    "mach-gate", workdir, ...gate.argv,
  ];
}
