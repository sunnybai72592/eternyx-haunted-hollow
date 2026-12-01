// Fixed synthetic fixture; never import or execute user-provided files.
import {readFile} from "node:fs/promises";
import {sum} from "./math.mjs";
const config=JSON.parse(await readFile(new URL("./config.json",import.meta.url),"utf8"));
if(process.versions.node.split(".")[0]!=="22"||config.schema!=="eternyx-developer-smoke-v1"||sum(config.values)!==42)throw Error("Fixed Node guest smoke failed.");
process.stdout.write(JSON.stringify({schema:"eternyx-developer-fixed-smoke-v1",esm:true,json:true,answer:42})+"\n");
