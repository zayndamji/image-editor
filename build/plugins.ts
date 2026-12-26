import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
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

const policy = (script: string, connect: string) => [
  "default-src 'none'", `script-src ${script} 'wasm-unsafe-eval' blob:`, "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", `connect-src ${connect}`, "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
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
        const files = ['./', 'icon.svg', 'manifest.webmanifest', ...Object.keys(bundle).filter((f) => f !== 'index.html')];
        const hash = createHash('sha256');
        for (const f of Object.values(bundle)) hash.update(f.type === 'chunk' ? f.code : f.source);
        const source = readFileSync('build/service-worker.js', 'utf8')
          .replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash.digest('hex').slice(0, 12));
        this.emitFile({ type: 'asset', fileName: 'service-worker.js', source });
      },
    },
  };
}

/** One HTML file with everything inside, for opening by double-click. */
export function singleFile(outDir: string, name: string): Plugin {
  return {
    name: 'single-file',
    apply: 'build',
    closeBundle() {
      let html = readFileSync(join(outDir, 'index.html'), 'utf8'), script = '';
      html = html
        .replace(/<link rel="(icon|manifest)"[^>]*>\s*/g, '')
        .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, f) => `<style>${readFileSync(join(outDir, f), 'utf8')}</style>`)
        .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, f) => {
          script = readFileSync(join(outDir, f), 'utf8').replaceAll('</script', '<\\/script');
          return '';
        });
      const hash = createHash('sha256').update(script).digest('base64');
      html = html.replace('<!-- policy -->', () => meta(policy(`'sha256-${hash}'`, 'data:')))
        .replace('</body>', () => `<script type="module">${script}</script>\n</body>`);
      rmSync(outDir, { recursive: true });
      writeFileSync(name, html);
    },
  };
}
