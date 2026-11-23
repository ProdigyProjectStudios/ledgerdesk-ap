// Loads the evidence index the browser and the server both query.
// A full snapshot (corpus.json.gz) is excluded from Git; without it the app
// runs on the committed fictional sample and says so.
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { createIndex } from "../dist/agent.mjs";

// The corpus is a private runtime input, never a build input, so it is looked up
// across the directories this server can be started from (dev runs in the
// artifact directory, production runs from the monorepo root).
export const SEARCH_ROOTS = [
  process.env.LEDGERDESK_DATA_DIR,
  process.cwd(),
  path.resolve(import.meta.dirname, ".."),
  path.resolve(import.meta.dirname, "..", ".."),
  path.resolve(import.meta.dirname, "..", "..", ".."),
  "/home/runner/workspace",
].filter(Boolean);

function under(names) {
  const out = [];
  for (const root of SEARCH_ROOTS) {
    for (const name of names) out.push(path.join(root, name));
  }
  return out;
}

const GZ_CANDIDATES = [
  ...(process.env.LEDGERDESK_CORPUS ? [process.env.LEDGERDESK_CORPUS] : []),
  ...under([
    "private/corpus.json.gz",
    "corpus.json.gz",
    "artifacts/api-server/private/corpus.json.gz",
    "artifacts/ledgerdesk-ap/private/corpus.json.gz",
    "dist/corpus.json.gz",
  ]),
];

const PLAIN_CANDIDATES = under([
  "private/corpus.json",
  "corpus.json",
  "artifacts/api-server/private/corpus.json",
  "dist/corpus.json",
]);

// The committed fictional sample stays with the browser app; the server reuses it
// so both halves of the app describe the same fallback.
const SAMPLE_CANDIDATES = under([
  "artifacts/ledgerdesk-ap/public/sample.json",
  "ledgerdesk-ap/public/sample.json",
  "../ledgerdesk-ap/public/sample.json",
  "public/sample.json",
  "sample.json",
  "dist/sample.json",
]);

async function firstReadable(paths, read) {
  for (const candidate of paths) {
    try {
      return { value: await read(candidate), path: candidate };
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }
  return null;
}

export async function loadDataset() {
  const gz = await firstReadable(GZ_CANDIDATES, async (file) =>
    JSON.parse(gunzipSync(await readFile(file)).toString("utf8")),
  );
  if (gz) return { db: gz.value, mode: "full", source: gz.path };

  const plain = await firstReadable(PLAIN_CANDIDATES, async (file) =>
    JSON.parse(await readFile(file, "utf8")),
  );
  if (plain) return { db: plain.value, mode: "full", source: plain.path };

  const sample = await firstReadable(SAMPLE_CANDIDATES, async (file) =>
    JSON.parse(await readFile(file, "utf8")),
  );
  if (sample) return { db: sample.value, mode: "sample", source: sample.path };

  throw new Error(
    "No evidence index is available. No private snapshot was supplied and the committed sample could not be found.",
  );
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
