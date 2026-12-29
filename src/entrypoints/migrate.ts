import path from "node:path";
import { runMigrationsCli } from "@/db/migrate";

void runMigrationsCli({
  core: path.resolve(process.cwd(), "drizzle"),
  extension: path.resolve(process.cwd(), "drizzle-extension"),
});
