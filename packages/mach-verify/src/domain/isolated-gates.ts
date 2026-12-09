import { normalizeManifest } from "./gate-manifest.ts";
import type { Gate, GateManifest } from "./gate-manifest.ts";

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
    uid: number, gid: number, gate: Gate): string[] {
  if (!/^sha256:[0-9a-f]{64}(?![\s\S])/.test(image)) throw new Error("Expected immutable local image ID");
  if (!/^mach-gate-[0-9a-f-]{36}(?![\s\S])/.test(name) ||
      !root.startsWith("/") || /[,\r\n"\0]/.test(root) ||
      !Number.isSafeInteger(uid) || uid <= 0 || !Number.isSafeInteger(gid) || gid <= 0) {
    throw new Error("Invalid isolated container identity or mount");
  }
  const workdir = gate.cwd === "." ? "/work" : "/work/" + gate.cwd;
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
    "--entrypoint", "/bin/sh", "--workdir", "/", image, "-c",
    'umask 077; cp -R /snapshot/. /work/ && cd "$1" && shift && exec "$@"',
    "mach-gate", workdir, ...gate.argv,
  ];
}
