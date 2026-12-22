import {
  createWriteStream,
  existsSync,
  mkdirSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { join, extname, basename } from "node:path";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage } from "node:http";
import { createHash, randomUUID } from "node:crypto";

const MIME: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".html": "text/html; charset=utf-8",
};

export function contentTypeFor(filePath: string): string {
  return MIME[extname(filePath).toLowerCase()] || "application/octet-stream";
}

export function bundleDir(
  dataDir: string,
  service: string,
  version: string,
): string {
  return join(dataDir, "bundles", service, version);
}

export function publicBundleUrl(
  publicBaseUrl: string,
  service: string,
  version: string,
  file = "index.js",
): string {
  const path = `/bundles/${service}/${version}/${file}`;
  return publicBaseUrl ? `${publicBaseUrl}${path}` : path;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

function parseMultipartBoundary(contentType: string): string | null {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  return match ? match[1] || match[2] || null : null;
}

/** Minimal multipart parser for single/multiple file parts. */
function parseMultipart(buffer: Buffer, boundary: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const delim = Buffer.from(`--${boundary}`);
  let start = buffer.indexOf(delim);
  while (start >= 0) {
    const afterDelim = start + delim.length;
    if (buffer.slice(afterDelim, afterDelim + 2).toString() === "--") break;
    const headerStart =
      buffer[afterDelim] === 13 ? afterDelim + 2 : afterDelim + 1;
    const headerEnd = buffer.indexOf("\r\n\r\n", headerStart);
    if (headerEnd < 0) break;
    const headers = buffer.slice(headerStart, headerEnd).toString("utf8");
    const bodyStart = headerEnd + 4;
    const next = buffer.indexOf(delim, bodyStart);
    if (next < 0) break;
    let bodyEnd = next - 2; // strip trailing CRLF
    if (bodyEnd < bodyStart) bodyEnd = next;
    const nameMatch =
      /filename="([^"]+)"/i.exec(headers) || /name="([^"]+)"/i.exec(headers);
    const name = nameMatch?.[1] || "index.js";
    files.set(basename(name), buffer.slice(bodyStart, bodyEnd));
    start = next;
  }
  return files;
}

export interface UploadResult {
  files: string[];
  bundleUrl: string;
  dir: string;
}

/**
 * Accept uploads as:
 * - raw JS body (application/javascript | text/javascript | application/octet-stream)
 * - JSON { "index.js": "...", "style.css": "..." } or { files: { ... } }
 * - multipart/form-data with file fields
 */
export async function handleUpload(
  req: IncomingMessage,
  dataDir: string,
  publicBaseUrl: string,
  service: string,
  version: string,
): Promise<UploadResult> {
  const dir = bundleDir(dataDir, service, version);
  mkdirSync(dir, { recursive: true });

  const contentType = (req.headers["content-type"] || "").toLowerCase();
  const written: string[] = [];

  if (contentType.includes("multipart/form-data")) {
    const boundary = parseMultipartBoundary(contentType);
    if (!boundary) throw new Error("Missing multipart boundary");
    const body = await readBody(req);
    const files = parseMultipart(body, boundary);
    if (files.size === 0) throw new Error("No files in multipart body");
    for (const [name, data] of files) {
      writeFileSync(join(dir, name), data);
      written.push(name);
    }
  } else if (contentType.includes("application/json")) {
    const body = await readBody(req);
    const json = JSON.parse(body.toString("utf8")) as
      | Record<string, string>
      | { files: Record<string, string> };
    const files =
      "files" in json && json.files
        ? json.files
        : (json as Record<string, string>);
    for (const [name, content] of Object.entries(files)) {
      if (typeof content !== "string") continue;
      const safe = basename(name);
      writeFileSync(join(dir, safe), content, "utf8");
      written.push(safe);
    }
  } else {
    // Raw body → index.js (optionally filename via ?filename=)
    const url = new URL(req.url || "/", "http://localhost");
    const filename = basename(url.searchParams.get("filename") || "index.js");
    const tmp = join(dir, `.upload-${randomUUID()}`);
    await pipeline(req, createWriteStream(tmp));
    const dest = join(dir, filename);
    // atomic-ish move
    const { renameSync, readFileSync } = await import("node:fs");
    try {
      renameSync(tmp, dest);
    } catch {
      writeFileSync(dest, readFileSync(tmp));
      unlinkSync(tmp);
    }
    written.push(filename);
  }

  if (!written.includes("index.js") && !existsSync(join(dir, "index.js"))) {
    throw new Error("Upload must include index.js");
  }

  // Touch a checksum sidecar for ops visibility
  const indexPath = join(dir, "index.js");
  if (existsSync(indexPath)) {
    const { readFileSync } = await import("node:fs");
    const hash = createHash("sha256")
      .update(readFileSync(indexPath))
      .digest("hex")
      .slice(0, 16);
    writeFileSync(join(dir, ".checksum"), `${hash}  index.js\n`);
  }

  return {
    files: written,
    bundleUrl: publicBundleUrl(publicBaseUrl, service, version),
    dir,
  };
}

export async function isBundleReachable(
  bundleUrl: string,
  publicBaseUrl: string,
  localOrigin: string,
  dataDir: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  let absolute = bundleUrl;
  if (bundleUrl.startsWith("/")) {
    absolute = `${publicBaseUrl || localOrigin}${bundleUrl}`;
  }

  // Fast-path: local relative /bundles/... on disk
  try {
    const u = new URL(absolute, localOrigin);
    const match = /^\/bundles\/([^/]+)\/([^/]+)\/(.+)$/.exec(u.pathname);
    if (match) {
      const filePath = join(
        dataDir,
        "bundles",
        match[1]!,
        match[2]!,
        match[3]!,
      );
      if (existsSync(filePath)) {
        return { ok: true, status: 200 };
      }
      return {
        ok: false,
        status: 404,
        error: `Bundle not found on disk: ${filePath}`,
      };
    }
  } catch {
    // fall through to HTTP check
  }

  try {
    const res = await fetch(absolute, { method: "GET", redirect: "follow" });
    if (res.status === 200) return { ok: true, status: 200 };
    return {
      ok: false,
      status: res.status,
      error: `bundleUrl returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: `bundleUrl unreachable: ${(err as Error).message}`,
    };
  }
}
