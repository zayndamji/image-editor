import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

/** The codec packages look for their .wasm next to themselves. We pass the bytes in, so remove those links. */
export function codecLinks(): Plugin {
  return {
    name: 'codec-links',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@jsquash') || !/\.js($|\?)/.test(id)) return;
      const own = code.replace(/new URL\((["'])[^"']+\.wasm\1,\s*import\.meta\.url\)/g, '({href:""})').replaceAll('import.meta', 'codecMeta');
      return { code: `const codecMeta = { url: '' };\n${own}`, map: null };
    },
  };
}

/** The licences of everything that ends up in the builds, which most of them require us to include. */
function licences(): string {
  const names = ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/oxipng', '@jsquash/webp', 'libheif-js', 'mediabunny', '@mediabunny/aac-encoder', 'utif2', 'pako', 'gifenc', 'fflate', 'svelte'];
  return names.map((name) => {
    const dir = join('node_modules', name), about = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const folders = [dir, join(dir, 'codec'), join(dir, 'libheif-wasm'), join(dir, 'licenses/ffmpeg')].filter((d) => existsSync(d));
    const texts = folders.flatMap((d) => readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e|notice|copying)/i.test(f.name)).map((f) => readFileSync(join(d, f.name), 'utf8')));
    const link = String(about.repository?.url ?? about.repository ?? about.homepage ?? `https://www.npmjs.com/package/${name}`);
    return `${name} ${about.version}\nLicence: ${about.license}\nSource: ${link}\n\n${texts.join('\n\n')}`;
  }).concat(readFileSync('src/engine/models/CREDITS.txt', 'utf8')).join(`\n\n${'='.repeat(80)}\n\n`);
}

const policy = (script: string, connect: string) => [
  "default-src 'none'", `script-src ${script} 'wasm-unsafe-eval' blob:`, "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "media-src blob:", `connect-src ${connect}`, "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');
const meta = (content: string) => `<meta http-equiv="Content-Security-Policy" content="${content}">`;

/** The site: a security policy, and a service worker that keeps every file for offline use. */
export function site(): Plugin {
  return {
    name: 'site',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<!-- policy -->', meta(policy("'self'", "'self'"))),
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = ['./', 'icon.svg', 'icon.png', 'manifest.webmanifest', ...Object.keys(bundle).filter((f) => f !== 'index.html')];
        const hash = createHash('sha256');
        for (const f of Object.values(bundle)) hash.update(f.type === 'chunk' ? f.code : f.source);
        const source = readFileSync('build/service-worker.js', 'utf8')
          .replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash.digest('hex').slice(0, 12));
        this.emitFile({ type: 'asset', fileName: 'service-worker.js', source });
        this.emitFile({ type: 'asset', fileName: 'licences.txt', source: licences() });
      },
    },
  };
}

/** One HTML file with everything inside, for opening by double-click. Codecs and the model are compressed; `loadPart` unpacks them. */
export function singleFile(outDir: string, name: string): Plugin {
  return {
    name: 'single-file',
    apply: 'build',
    closeBundle() {
      let html = readFileSync(join(outDir, 'index.html'), 'utf8'), script = '';
      html = html
        .replace(/<link rel="(apple-touch-icon|manifest)"[^>]*>\s*/g, '')
        .replace(/(<link rel="icon" href=)"[^"]*"/, (_, start) => `${start}"data:image/svg+xml,${encodeURIComponent(readFileSync('public/icon.svg', 'utf8').trim())}"`)
        .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, f) => `<style>${readFileSync(join(outDir, f), 'utf8')}</style>`)
        .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, f) => {
          script = readFileSync(join(outDir, f), 'utf8').replaceAll('</script', '<\\/script')
            .replace(/data:application\/(?:wasm|octet-stream);base64,([A-Za-z0-9+/=]+)/g, (_, data) => `data:application/gzip;base64,${gzipSync(Buffer.from(data, 'base64'), { level: 9 }).toString('base64')}`);
          return '';
        });
      const hash = createHash('sha256').update(script).digest('base64');
      html = html.replace('<!-- policy -->', () => meta(policy(`'sha256-${hash}'`, 'data:')))
        .replace('</body>', () => `<script type="module">${script}</script>\n</body>`);
      rmSync(outDir, { recursive: true });
      writeFileSync(name, html);
      writeFileSync(name.replace(/[^/]+$/, 'licences.txt'), licences());
    },
  };
}
