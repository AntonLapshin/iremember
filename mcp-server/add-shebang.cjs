const { readFileSync, writeFileSync } = require("node:fs");
const f = "dist/index.js";
const c = readFileSync(f, "utf-8");
if (!c.startsWith("#!/usr")) {
  writeFileSync(f, "#!/usr/bin/env node\n" + c);
  console.log("  Added shebang to dist/index.js");
}
