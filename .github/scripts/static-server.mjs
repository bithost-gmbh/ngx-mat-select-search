#!/usr/bin/env node
/**
 * Minimal zero-dependency HTTP static file server for serving a built Angular
 * dist directory locally during Playwright E2E compatibility matrix runs.
 *
 * Usage:
 *   node static-server.mjs <dist-dir> [port]
 *
 * Security:
 *   - Binds strictly to 127.0.0.1.
 *   - Reconstructs CLI dist-dir, port, and request relative paths via
 *     copy-by-allowlist (`sanitize.mjs`) and verifies resolved realpaths remain
 *     inside distDir with no symlinks.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeFilePath, sanitizePort, sanitizeRelPath } from './sanitize.mjs';

const rawDistDirArg = process.argv[2] || '';
if (!rawDistDirArg) {
  console.error('Usage: node static-server.mjs <dist-dir> [port]');
  process.exit(1);
}

const cleanDistDirArg = sanitizeFilePath(rawDistDirArg, 'dist-dir');
const resolvedDistDir = path.resolve(cleanDistDirArg);
if (!fs.existsSync(resolvedDistDir) || !fs.statSync(resolvedDistDir).isDirectory()) {
  console.error(`Dist directory not found: ${resolvedDistDir}`);
  process.exit(1);
}
const realDistDir = fs.realpathSync(resolvedDistDir);
const port = sanitizePort(String(process.argv[3] || process.env['PORT'] || '4209'), 'PORT');

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'],
]);

const indexFile = path.join(realDistDir, 'index.html');

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  if (rawUrl.includes('\0') || rawUrl.length > 1024) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const queryIdx = rawUrl.indexOf('?');
  const rawPath = queryIdx === -1 ? rawUrl : rawUrl.slice(0, queryIdx);
  if (!rawPath.startsWith('/')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  let cleanRel = 'index.html';
  if (rawPath !== '/') {
    try {
      cleanRel = sanitizeRelPath(rawPath.slice(1), 'request path', { maxLen: 256 });
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
  }

  const candidate = path.resolve(realDistDir, cleanRel);
  const insideDist = candidate.startsWith(`${realDistDir}${path.sep}`);

  let filePath = indexFile;
  if (insideDist && fs.existsSync(candidate)) {
    const lstat = fs.lstatSync(candidate);
    if (lstat.isFile() && !lstat.isSymbolicLink()) {
      const realCandidate = fs.realpathSync(candidate);
      if (realCandidate.startsWith(`${realDistDir}${path.sep}`)) {
        filePath = realCandidate;
      }
    }
  }

  const ext = path.extname(filePath);
  const contentType = mimeTypes.get(ext) || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving ${realDistDir} on http://127.0.0.1:${port}`);
});
