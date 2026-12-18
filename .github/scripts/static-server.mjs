#!/usr/bin/env node
/**
 * Minimal zero-dependency HTTP static file server for serving a built Angular
 * dist directory locally during Playwright E2E compatibility matrix runs.
 *
 * Usage:
 *   node static-server.mjs <dist-dir> [port]
 *
 * Security:
 *   Binds strictly to 127.0.0.1 and verifies resolved paths remain inside distDir.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const distDirArg = process.argv[2];
if (!distDirArg) {
  console.error('Usage: node static-server.mjs <dist-dir> [port]');
  process.exit(1);
}

const distDir = path.resolve(distDirArg);
const port = Number(process.argv[3] || process.env['PORT'] || 4209);

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const candidate = path.resolve(distDir, `.${urlPath === '/' ? '/index.html' : urlPath}`);
  const insideDist = candidate === distDir || candidate.startsWith(`${distDir}${path.sep}`);

  let filePath = candidate;
  if (!insideDist || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving ${distDir} on http://127.0.0.1:${port}`);
});
