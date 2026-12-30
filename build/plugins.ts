import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** The fonts, character maps and decoders pdf.js reads while showing a page. They ship with the site. */
export function pdfAssets(): Plugin {
  const root = 'node_modules/pdfjs-dist';
  // The script decoders are for browsers without WebAssembly, and quickjs runs scripts, which we never do.
  const files = () => ['cmaps', 'standard_fonts', 'wasm', 'iccs'].flatMap((dir) => readdirSync(join(root, dir)).filter((f) => !/nowasm|quickjs/i.test(f)).map((f) => `${dir}/${f}`));
  return {
    name: 'pdf-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const file = decodeURIComponent((req.url ?? '').split('?')[0].slice(1));
        if (!files().includes(file)) return next();
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        res.end(readFileSync(join(root, file)));
      });
    },
    generateBundle() { for (const f of files()) this.emitFile({ type: 'asset', fileName: `pdfjs/${f}`, source: readFileSync(join(root, f)) }); },
  };
}

/** The licences of everything that ends up in the build, which most of them require us to include. */
function licences(): string {
  const names = ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/jxl', '@jsquash/oxipng', '@jsquash/webp', 'libheif-js', 'mediabunny', '@mediabunny/aac-encoder', '@mediabunny/flac-encoder', '@mediabunny/mp3-encoder', 'utif2', 'pako', 'gifenc', 'fflate', '@cantoo/pdf-lib', 'culori', 'node-html-better-parser', 'html-entities', 'tslib', 'pdfjs-dist', 'svelte', 'lean-qr', '@lucide/svelte', 'zxing-wasm', 'ag-psd', 'base64-js', '@zip.js/zip.js'];
  return names.map((name) => {
    const dir = join('node_modules', name), about = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const folders = [dir, join(dir, 'codec'), join(dir, 'libheif-wasm'), join(dir, 'licenses/ffmpeg'), join(dir, 'licenses/lame'), join(dir, 'licenses/libflac'), join(dir, 'cmaps'), join(dir, 'standard_fonts'), join(dir, 'wasm')].filter((d) => existsSync(d));
    const texts = folders.flatMap((d) => readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e(?!.*quickjs)|notice|copying)/i.test(f.name)).map((f) => readFileSync(join(d, f.name), 'utf8')));
    const link = String(about.repository?.url ?? about.repository ?? about.homepage ?? `https://www.npmjs.com/package/${name}`);
    return `${name} ${about.version}\nLicence: ${about.license}\nSource: ${link}\n\n${texts.join('\n\n')}`;
  }).concat(readFileSync('src/engine/av1/LICENSES.txt', 'utf8'), readFileSync('src/engine/old/LICENSES.txt', 'utf8'), readFileSync('src/engine/models/CREDITS.txt', 'utf8'), readFileSync('build/libjxl-licences.txt', 'utf8'), zxingCpp()).join(`\n\n${'='.repeat(80)}\n\n`);
}

/** The C++ library inside zxing-wasm has its own licence, the Apache one that pdf.js also uses. */
const zxingCpp = () => `zxing-cpp (compiled into zxing-wasm)\nLicence: Apache-2.0\nSource: https://github.com/zxing-cpp/zxing-cpp\n\n${readFileSync('node_modules/pdfjs-dist/LICENSE', 'utf8')}`;

/** Workers are started from blobs so that they follow this policy too. A worker in its own file would not. */
const policy = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "media-src blob:", "connect-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');

/** The site: a security policy, and a service worker that keeps every file for offline use. */
export function site(): Plugin {
  return {
    name: 'site',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<!-- policy -->', `<meta http-equiv="Content-Security-Policy" content="${policy}">`),
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const examples = readdirSync('public/examples').map((f) => `examples/${f}`);
        const files = ['./', 'icon.svg', 'icon.png', 'manifest.webmanifest', ...examples, ...Object.keys(bundle).filter((f) => f !== 'index.html')];
        const hash = createHash('sha256');
        for (const f of Object.values(bundle)) hash.update(f.type === 'chunk' ? f.code : f.source);
        for (const f of examples) hash.update(readFileSync(`public/${f}`));
        const source = readFileSync('build/service-worker.js', 'utf8')
          .replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash.digest('hex').slice(0, 12));
        this.emitFile({ type: 'asset', fileName: 'service-worker.js', source });
        this.emitFile({ type: 'asset', fileName: 'licences.txt', source: licences() });
      },
    },
  };
}
