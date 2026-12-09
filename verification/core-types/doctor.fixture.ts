import type { DoctorProbe, DoctorProbeResult, DoctorReport } from "@mach-stack/preset-sdk";

export function doctorTypeFixture(probe: DoctorProbe, report: DoctorReport): void {
  // @ts-expect-error arbitrary tool IDs are not probe commands
  probe("sh");
  // @ts-expect-error observed output is required
  const invalid: DoctorProbeResult = { status: "observed" };
  // @ts-expect-error readiness is immutable
  report.status = "ready";
  void invalid;
}
