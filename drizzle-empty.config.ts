// drizzle-empty.config.ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
    dialect: "postgresql", // Replace with your database dialect (e.g., "mysql", "sqlite")
    schema: "./empty-schema.ts",
    dbCredentials: {
        url: process.env.DATABASE_URL || "",
    },
});
