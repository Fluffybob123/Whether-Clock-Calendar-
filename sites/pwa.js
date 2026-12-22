import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const SW_FILE_NAME = 'sw.js';

function toUrlPath(filePath) {
  return `/${filePath.split(/[\\/]/).join('/')}`;
}

function readFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...readFiles(fullPath));
    else if (entry.isFile()) files.push(fullPath);
  }
  return files;
}

/**
 * Writes a versioned service worker after the build is on disk. The worker
 * precaches the app shell and every built or public file, so the app can open
 * offline. The hash changes when any file changes, which gives a new cache.
 */
export function pwaPlugin() {
  let outDir = '';
  return {
    name: 'whether-pwa',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = new Map();
      for (const fullPath of readFiles(outDir)) {
        const urlPath = toUrlPath(relative(outDir, fullPath));
        if (urlPath === `/${SW_FILE_NAME}`) continue;
        files.set(urlPath, readFileSync(fullPath));
      }

      const urls = [...files.keys()].sort();
      const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8');
      const hash = createHash('sha256');
      hash.update(template);
      for (const url of urls) {
        hash.update(url);
        hash.update(files.get(url));
      }
      const version = hash.digest('hex').slice(0, 12);
      const source = template
        .replace('__CACHE_VERSION__', () => version)
        .replace('__PRECACHE_URLS__', () => JSON.stringify(urls));
      writeFileSync(join(outDir, SW_FILE_NAME), source, 'utf8');
    },
  };
}
