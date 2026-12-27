import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";

const demo = process.argv.includes("--demo");
const directory = demo ? "demo-dist/" : "dist/";
rmSync(directory, { recursive: true, force: true });
mkdirSync(directory);
await build({
  entryPoints: ["ui/app.js"],
  bundle: true,
  outfile: directory + "app.js",
  define: { LOCAL_DEMO: JSON.stringify(demo) },
  minify: true,
});
for (const name of ["index.html", "style.css"])
  copyFileSync("ui/" + name, directory + name);
const font = "node_modules/@fontsource-variable/dm-sans/";
copyFileSync(
  font + "files/dm-sans-latin-wght-normal.woff2",
  directory + "dm.woff2",
);
copyFileSync(font + "LICENSE", directory + "font-license.txt");
copyFileSync("node_modules/lucide/LICENSE", directory + "icons-license.txt");
