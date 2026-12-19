import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildOpenApiDocument, serializeOpenApiDocument } from "@/features/api/openapi";

const OUTPUT = fileURLToPath(new URL("../src/features/api/openapi.json", import.meta.url));

const doc = buildOpenApiDocument();
writeFileSync(OUTPUT, serializeOpenApiDocument(doc), "utf8");
process.stdout.write(`wrote ${OUTPUT}\n`);
