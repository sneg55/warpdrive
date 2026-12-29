import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema/extension.ts",
  out: "./drizzle-extension",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  verbose: true,
  strict: true,
});
