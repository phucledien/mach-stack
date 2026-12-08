import { parseArgs } from "node:util";
import { checkArchitecture } from "./check.mjs";
try {
  const {values,positionals} = parseArgs({allowPositionals:true, options:{
    root:{type:"string"},format:{type:"string",default:"text"},tsconfig:{type:"string"},
  }});
  if (positionals.length !== 1 || positionals[0] !== "check" || !values.root ||
      !["text","json"].includes(values.format)) throw new Error("Invalid arguments");
  const result = checkArchitecture(values.root,{tsconfig:values.tsconfig});
  if (values.format === "json") console.log(JSON.stringify(result,null,2));
  else if (result.errors.length) console.error(result.errors.join("\n"));
  else console.log(`Architecture: ${result.files.length} TypeScript files checked; no forbidden edges or cycles.`);
  if (result.errors.length) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  console.error("Usage: mach architect check --root <source-directory> [--tsconfig <path>] [--format json|text]");
  process.exitCode = 2;
}
