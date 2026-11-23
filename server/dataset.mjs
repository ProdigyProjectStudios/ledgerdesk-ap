// Loads the evidence index the browser and the server both query.
// A full snapshot (dist/corpus.json.gz) is excluded from Git; without it the app
// runs on the committed fictional sample and says so.
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { createIndex } from "../dist/agent.mjs";

export const DIST_DIR = path.resolve(import.meta.dirname, "..", "dist");

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

export async function loadDataset() {
  const full = path.join(DIST_DIR, "corpus.json.gz");
  try {
    const bytes = await readFile(full);
    return {
      db: JSON.parse(gunzipSync(bytes).toString("utf8")),
      mode: "full",
      source: "dist/corpus.json.gz",
    };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const plain = path.join(DIST_DIR, "corpus.json");
  try {
    return { db: await readJson(plain), mode: "full", source: "dist/corpus.json" };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const sample = path.join(DIST_DIR, "sample.json");
  try {
    return { db: await readJson(sample), mode: "sample", source: "dist/sample.json" };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    throw new Error(
      "No evidence index is available. dist/sample.json is missing and no private snapshot was supplied.",
    );
  }
}

export async function openEvidence() {
  const { db, mode, source } = await loadDataset();
  if (!db.messages?.length)
    throw new Error("The evidence index contains no messages");
  const index = createIndex(db);
  return {
    index,
    mode,
    source,
    summary: {
      mode,
      source,
      messages: db.messages.length,
      attachmentReferences: Object.keys(db.docs || {}).length,
      vendors: new Set(db.messages.map((m) => m.vendor)).size,
      qualitySample: (db.eval || []).length,
      semanticModel: Boolean(db.semantic),
      fieldEvaluation: db.fieldsEval?.n ?? null,
      firstDate: db.messages[0].date,
      lastDate: db.messages.at(-1).date,
    },
  };
}
