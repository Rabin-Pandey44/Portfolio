// Copies only the public website files into server/site, ready to upload with the worker.
import { cpSync, rmSync } from "node:fs";

const root = new URL("../", import.meta.url);
const site = new URL("./site/", import.meta.url);
rmSync(site, { recursive: true, force: true });
for (const name of ["index.html", "style.css", "script.js", "i18n.js", "images", "blogs", "fundraise"]) {
  cpSync(new URL(name, root), new URL(name, site), { recursive: true, filter: (path) => !/\/\.[^/]+$/.test(path) });
}
