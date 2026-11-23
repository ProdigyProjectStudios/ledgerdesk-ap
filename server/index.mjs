// Ledgerdesk AP server: serves the authored browser application from dist/ and
// the server-side AI conversation layer. Read-only: no mail, payment, shell or
// outbound network action beyond the managed model endpoint.
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { openEvidence } from "./dataset.mjs";
import {
  converse,
  deterministicFrom,
  modelInfo,
  nextContext,
  probeModel,
  sourcesFrom,
  InferenceError,
} from "./chat.mjs";
import { toolNames } from "./evidence.mjs";

const DIST_DIR = path.resolve(import.meta.dirname, "..", "dist");

const PORT = Number(process.env.PORT);
if (!Number.isInteger(PORT) || PORT <= 0)
  throw new Error("PORT environment variable is required but was not provided.");

const BASE = (process.env.BASE_PATH || "/").replace(/\/+$/, "");
const API_BASE = `${BASE}/api/ledgerdesk`;
const ACCESS_TOKEN = process.env.LEDGERDESK_ACCESS_TOKEN || "";
const COOKIE = "ledgerdesk_access";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".zip": "application/zip",
  ".gz": "application/gzip",
};

const evidence = await openEvidence();

function log(event, detail = {}) {
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...detail }));
}

log("evidence index opened", {
  mode: evidence.mode,
  source: evidence.source,
  messages: evidence.summary.messages,
  attachmentReferences: evidence.summary.attachmentReferences,
  model: modelInfo().model,
  modelConfigured: modelInfo().configured,
  endpoint: modelInfo().endpoint,
  accessTokenRequired: Boolean(ACCESS_TOKEN),
  basePath: BASE || "/",
});

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// Optional gate. When LEDGERDESK_ACCESS_TOKEN is set, both the page and every
// data endpoint require it, so a full snapshot can be hosted without exposing the
// derived financial records. Unset in sample mode, which holds fictional records.
function authorised(req, url) {
  if (!ACCESS_TOKEN) return true;
  const supplied = url.searchParams.get("token") || parseCookies(req.headers.cookie)[COOKIE];
  return supplied === ACCESS_TOKEN;
}

async function readJson(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new InferenceError("body_too_large", "Request body is too large.", 413);
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new InferenceError("invalid_json", "Request body must be JSON.", 400);
  }
}

async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname.slice(BASE.length));
  if (!rel || rel === "/") rel = "/index.html";
  const target = path.join(DIST_DIR, rel);
  if (!target.startsWith(DIST_DIR + path.sep) && target !== DIST_DIR)
    return send(res, 403, "Forbidden");

  let info;
  try {
    info = await stat(target);
  } catch {
    return send(res, 404, "Not found");
  }
  if (info.isDirectory()) return send(res, 404, "Not found");

  const type = MIME[path.extname(target).toLowerCase()] || "application/octet-stream";
  res.writeHead(200, {
    "content-type": type,
    "content-length": info.size,
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(target).pipe(res);
}

function publicHealth() {
  const info = modelInfo();
  return {
    ok: info.configured,
    readOnly: true,
    dataset: evidence.summary,
    model: info,
    tools: toolNames(),
    accessTokenRequired: Boolean(ACCESS_TOKEN),
  };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");

  if (req.method === "GET" && url.pathname === `${API_BASE}/health`)
    return send(res, 200, publicHealth());

  if (req.method === "GET" && url.pathname === API_BASE + "/dataset") {
    if (!authorised(req, url))
      return send(res, 401, { ok: false, error: { code: "unauthorised", message: "Access token required." } });
    // The full snapshot is deliberately not a static file: it travels over this
    // endpoint, behind the access token, and the gzip is streamed unchanged.
    if (evidence.source.endsWith(".gz")) {
      res.writeHead(200, {
        "content-type": "application/json",
        "content-encoding": "gzip",
        "cache-control": "no-store",
      });
      return createReadStream(evidence.source).pipe(res);
    }
    return send(res, 200, await readFile(evidence.source, "utf8"), {
      "content-type": "application/json; charset=utf-8",
    });
  }

  if (req.method === "GET" && url.pathname === `${API_BASE}/probe`) {
    if (!authorised(req, url)) return send(res, 401, { ok: false, error: { code: "unauthorised", message: "Access token required." } });
    if (!modelInfo().configured)
      return send(res, 503, {
        ok: false,
        error: {
          code: "model_unavailable",
          message: "The managed model credentials are not available to this server.",
        },
      });
    try {
      const reply = await probeModel();
      return send(res, 200, { ok: true, model: modelInfo().model, reply });
    } catch (err) {
      const e = err instanceof InferenceError ? err : new InferenceError("model_error", String(err?.message || err));
      return send(res, e.status, { ok: false, error: { code: e.code, message: e.message } });
    }
  }

  if (req.method === "POST" && url.pathname === `${API_BASE}/chat`) {
    if (!authorised(req, url))
      return send(res, 401, { ok: false, error: { code: "unauthorised", message: "Access token required." } });
    try {
      const body = await readJson(req);
      const started = Date.now();
      const outcome = await converse({
        evidence,
        question: body.question,
        history: body.history,
        context: body.context,
      });
      const info = modelInfo();
      const response = {
        ok: true,
        question: String(body.question ?? "").trim(),
        text: outcome.text,
        model: info.model,
        provider: info.provider,
        managedBy: info.managedBy,
        sources: sourcesFrom(outcome.calls),
        deterministic: deterministicFrom(outcome.calls),
        toolTrace: outcome.trace,
        context: nextContext(outcome.calls, body.context),
        dataset: evidence.summary,
        usage: {
          promptTokens: outcome.usage.prompt_tokens ?? null,
          completionTokens: outcome.usage.completion_tokens ?? null,
          totalTokens: outcome.usage.total_tokens ?? null,
          modelRounds: outcome.rounds,
          elapsedMs: Date.now() - started,
        },
        limits: info.limits,
      };
      log("chat answered", {
        question: response.question.slice(0, 120),
        model: info.model,
        tools: outcome.trace.map((t) => t.tool),
        toolCalls: outcome.calls.length,
        sources: response.sources.length,
        tokens: response.usage.totalTokens,
        elapsedMs: response.usage.elapsedMs,
      });
      return send(res, 200, response);
    } catch (err) {
      const e =
        err instanceof InferenceError
          ? err
          : new InferenceError("internal_error", String(err?.message || err), 500);
      log("chat failed", { code: e.code, status: e.status, message: e.message.slice(0, 200) });
      return send(res, e.status, {
        ok: false,
        error: { code: e.code, message: e.message, fallbackUsed: false },
      });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD")
    return send(res, 405, "Method not allowed");

  if (!authorised(req, url)) return send(res, 401, "Access token required");

  const token = url.searchParams.get("token");
  if (ACCESS_TOKEN && token) {
    res.writeHead(302, {
      location: url.pathname,
      "set-cookie": `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`,
      "cache-control": "no-store",
    });
    return res.end();
  }

  return serveStatic(req, res, url);
});

server.listen(PORT, "0.0.0.0", () => log("server listening", { port: PORT }));
