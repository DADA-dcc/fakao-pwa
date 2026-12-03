/**
 * serve.mjs — 零依赖静态服务器（node 内置 http / fs），托管仓库根目录。
 *
 * 用途：给 vrt/ 的 Playwright 截图提供稳定同源的 http 环境（file:// 下
 * 相对路径、fetch、PWA manifest 行为都和线上不一致）。
 *
 * 行为约定（与 spec 一致）：
 *  - 端口 8099（可用 VRT_PORT 覆盖），监听 127.0.0.1（可用 VRT_HOST 覆盖）。
 *  - 目录请求自动补 index.html，所以 `/privacy/` → `privacy/index.html`。
 *  - 存在的文件（含 `/404.html` 本身）一律 200，保证 Playwright 的
 *    webServer.url 探活能通过。
 *  - 不存在的路径 → **404 状态码 + 404.html 的内容**。
 *  - 只读、不做目录列表、禁止 `..` 越界到仓库根目录之外。
 */
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname, join, resolve, sep } from 'node:path';

/** 仓库根目录 = 本文件所在目录（vrt/）的上一级 */
const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.VRT_PORT || 8099);
const HOST = process.env.VRT_HOST || '127.0.0.1';

/** 扩展名 → Content-Type */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
};

const NOT_FOUND_PAGE = join(ROOT, '404.html');

/**
 * 404.html 自带 `<meta http-equiv="refresh" content="0; url=/">` + 内联
 * `location.replace('/')`：真实访问会立刻跳回首页，视觉回归根本拍不到它。
 * 给这个文档加 CSP `sandbox allow-same-origin`：渲染/CSS 完全不变，但浏览器
 * 会拒绝执行 meta refresh 与内联脚本，于是 404 页能停在原地被截图。
 * 只作用于 404.html 自身的响应，且不改动站点文件的任何一个字节。
 */
const NOT_FOUND_HEADERS = { 'Content-Security-Policy': 'sandbox allow-same-origin' };

function mimeOf(file) {
  return MIME[extname(file).toLowerCase()] || 'application/octet-stream';
}

/** 把 URL 路径解析成 ROOT 内的绝对文件路径；越界返回 null */
function resolvePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null; // 非法百分号编码
  }
  if (decoded.includes('\0')) return null;
  const target = resolve(join(ROOT, decoded));
  if (target !== ROOT && !target.startsWith(ROOT + sep)) return null;
  return target;
}

/** 是否就是站点自己的 404.html（大小写不敏感，Windows 路径） */
function isNotFoundFile(p) {
  return p.toLowerCase() === NOT_FOUND_PAGE.toLowerCase();
}

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** 发文件；返回是否已响应 */
function sendFile(req, res, file, status = 200, extraHeaders = {}) {
  let size;
  try {
    size = statSync(file).size;
  } catch {
    return false;
  }
  res.writeHead(status, {
    'Content-Type': mimeOf(file),
    'Content-Length': size,
    // 视觉回归不需要缓存语义，一律 no-store，避免任何磁盘/内存缓存干扰
    'Cache-Control': 'no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
  return true;
}

function sendNotFound(req, res) {
  // 不存在的路径：404 状态 + 站点自己的 404.html 内容
  if (isFile(NOT_FOUND_PAGE) && sendFile(req, res, NOT_FOUND_PAGE, 404, NOT_FOUND_HEADERS)) return;
  const body = '404 Not Found\n';
  res.writeHead(404, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store, max-age=0',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('405 Method Not Allowed\n');
    return;
  }

  const { pathname } = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const target = resolvePath(pathname);
  if (!target) return sendNotFound(req, res);

  if (isFile(target)) {
    return sendFile(req, res, target, 200, isNotFoundFile(target) ? NOT_FOUND_HEADERS : {});
  }

  if (isDir(target)) {
    const indexFile = join(target, 'index.html');
    if (isFile(indexFile)) return sendFile(req, res, indexFile);
    return sendNotFound(req, res);
  }

  return sendNotFound(req, res);
});

server.on('error', (err) => {
  console.error(`[vrt serve] 启动失败：${err.message}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[vrt serve] ${ROOT} → http://${HOST}:${PORT}/  (404.html = 404 兜底)`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
