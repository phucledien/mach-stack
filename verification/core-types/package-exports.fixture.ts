import type { GateManifest } from "@mach-stack/verify";
import type { LanguageRegistry } from "@mach-stack/preset-sdk";
import type { ArchitectureNode } from "@mach-stack/architect/core";
import type { SpecResult } from "@mach-stack/spec";
import type { GenerationIO } from "@mach-stack/create-mach";
// @ts-expect-error private source subpaths are not package exports
import type { Gate } from "@mach-stack/verify/src/domain/gate-manifest.ts";

export type PublicContracts = readonly [GateManifest, LanguageRegistry, ArchitectureNode, SpecResult, GenerationIO, Gate];
