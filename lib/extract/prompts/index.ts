/**
 * The prompt versions: each folder here holds a version's instructions
 * (prompt.md) and output schema (schema.ts). A new version is a new
 * folder plus one line in SCHEMAS.
 *
 * frozen.json lists the versions that have been used for real, with a
 * fingerprint (SHA-256) of each file. A test fails if a frozen file
 * changes: a change to a used prompt must become a new version.
 * Decision: docs/decisions.md, "Prompt versions are frozen folders".
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { Fields as FieldsV1 } from "./v1/schema";
import { Fields as FieldsV2 } from "./v2/schema";
import { Fields as FieldsV3 } from "./v3/schema";

const SCHEMAS = { v1: FieldsV1, v2: FieldsV2, v3: FieldsV3 };

/** Where the folders are. Read from the project root, where npm scripts run. */
export const PROMPTS_DIR = path.join(process.cwd(), "lib", "extract", "prompts");

export type Prompt = {
  version: string;
  /** prompt.md: the model's instructions (its system prompt). */
  instructions: string;
  /** The output schema, to check each reply. */
  schema: typeof FieldsV1;
  /** The same schema as JSON Schema, for the model. */
  jsonSchema: Record<string, unknown>;
};

export function loadPrompt(version: string): Prompt {
  if (!Object.hasOwn(SCHEMAS, version)) throw new Error(`no prompt version "${version}" in lib/extract/prompts/`);
  const schema = SCHEMAS[version as keyof typeof SCHEMAS];
  const instructions = readFileSync(path.join(PROMPTS_DIR, version, "prompt.md"), "utf8");
  return { version, instructions, schema, jsonSchema: toModelSchema(schema) };
}

/**
 * The JSON Schema keywords Gemini's structured output accepts (from the
 * `responseJsonSchema` notes in @google/genai 3.11.1). Others, such as
 * `pattern` and `$schema`, are left out of what the model sees; zod still
 * checks them on every reply.
 */
const MODEL_KEYWORDS = new Set([
  "$id", "$defs", "$ref", "$anchor", "type", "format", "title", "description", "enum", "items",
  "prefixItems", "minItems", "maxItems", "minimum", "maximum", "anyOf", "oneOf", "properties",
  "additionalProperties", "required", "propertyOrdering",
]);

/** A zod schema as JSON Schema, keeping only the keywords in MODEL_KEYWORDS. */
export function toModelSchema(schema: z.ZodType): Record<string, unknown> {
  return keepModelKeywords(z.toJSONSchema(schema)) as Record<string, unknown>;
}

function keepModelKeywords(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(keepModelKeywords);
  if (node === null || typeof node !== "object") return node;
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (!MODEL_KEYWORDS.has(key)) continue;
    if (key === "properties" || key === "$defs") {
      // Here the keys are field names, not keywords: keep them all.
      kept[key] = Object.fromEntries(Object.entries(value as object).map(([name, sub]) => [name, keepModelKeywords(sub)]));
    } else {
      kept[key] = keepModelKeywords(value);
    }
  }
  return kept;
}

/** The files of a version that may never change once it's used. */
const FROZEN_FILES = ["prompt.md", "schema.ts"];
const FROZEN_LIST = path.join(PROMPTS_DIR, "frozen.json");

type Fingerprint = Record<string, string>;

/**
 * SHA-256 of each of a version's files. Windows line endings count as
 * Unix ones, so a checkout on Windows (git can turn \n into \r\n) gives
 * the same fingerprint.
 */
export function fingerprint(version: string): Fingerprint {
  return Object.fromEntries(
    FROZEN_FILES.map((file) => {
      const text = readFileSync(path.join(PROMPTS_DIR, version, file), "utf8").replaceAll("\r\n", "\n");
      return [file, createHash("sha256").update(text).digest("hex")];
    }),
  );
}

/** frozen.json: each used version's fingerprint. */
export function readFrozen(): Record<string, Fingerprint> {
  return JSON.parse(readFileSync(FROZEN_LIST, "utf8")) as Record<string, Fingerprint>;
}

/** Why `version` can't be used for a real run, or null if it can: it must be frozen and unchanged. */
export function frozenProblem(version: string): string | null {
  const frozen = readFrozen()[version];
  if (!frozen) return `prompt ${version} isn't frozen yet (npm run extract -- --freeze)`;
  const now = fingerprint(version);
  const changed = FROZEN_FILES.filter((file) => now[file] !== frozen[file]);
  if (changed.length > 0) {
    return `prompt ${version} changed after it was used (${changed.join(", ")}): put the change in a new version folder`;
  }
  return null;
}

/** Adds `version` to frozen.json. Refuses if it's already there: a frozen version never changes. */
export function freeze(version: string): void {
  loadPrompt(version); // fails if the version doesn't exist
  const frozen = readFrozen();
  if (frozen[version]) throw new Error(`prompt ${version} is already frozen`);
  frozen[version] = fingerprint(version);
  writeFileSync(FROZEN_LIST, `${JSON.stringify(frozen, null, 2)}\n`);
}
