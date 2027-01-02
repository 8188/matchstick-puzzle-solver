import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const wantZip = args.includes('--zip');
const outArg = args.find((a) => a.startsWith('--out='));
const zipArg = args.find((a) => a.startsWith('--zip-out='));
const OUT_DIR = outArg ? path.resolve(ROOT, outArg.slice(6)) : path.join(ROOT, 'dist/minitool');
const ZIP_PATH = zipArg ? path.resolve(ROOT, zipArg.slice(10)) : path.join(ROOT, 'dist/tool.zip');

const ALLOWED_EXT = new Set(['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.woff', '.woff2', '.json']);

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function fail(message) {
    throw new Error(message);
}

function scanDisallowed(rel, content) {
    const checks = [
        ['fetch(', /\bfetch\s*\(/],
        ['XMLHttpRequest', /\bXMLHttpRequest\b/],
        ['new WebSocket(', /\bnew\s+WebSocket\s*\(/],
        ['new EventSource(', /\bnew\s+EventSource\s*\(/],
        ['new RTCPeerConnection(', /\bnew\s+RTCPeerConnection\s*\(/],
        ['new Worker(', /\bnew\s+Worker\s*\(/],
        ['new SharedWorker(', /\bnew\s+SharedWorker\s*\(/],
        ['eval(', /\beval\s*\(/],
        ['new Function(', /\bnew\s+Function\s*\(/],
        ['WebAssembly.', /\bWebAssembly\s*\./],
        ['window.open(', /\bwindow\.open\s*\(/],
        ['window.prompt(', /\bwindow\.prompt\s*\(/],
        ['location.href =', /\blocation\.href\s*=/],
        ['location.assign(', /\blocation\.assign\s*\(/],
        ['import.meta', /\bimport\.meta\b/],
        ['navigator.clipboard', /\bnavigator\.clipboard\b/],
        ['navigator.geolocation', /\bnavigator\.geolocation\b/],
        ['serviceWorker.register', /serviceWorker\.register/],
        ['requestFullscreen', /requestFullscreen\s*\(/],
        ['localStorage', /\blocalStorage\b/],
        ['sessionStorage', /\bsessionStorage\b/],
        ['indexedDB', /\bindexedDB\b/],
        ['document.cookie', /\bdocument\.cookie\b/],
    ];
    for (const [name, re] of checks) {
        if (re.test(content)) fail(`${rel} contains disallowed API: ${name}`);
    }
}

async function bundleApp() {
    const result = await build({
        entryPoints: [path.join(ROOT, 'src/minitool/entry.js')],
        bundle: true,
        format: 'iife',
        target: ['es2017', 'chrome61'],
        define: { '__XHS_MINITOOL__': 'true' },
        minify: true,
        legalComments: 'none',
        write: false,
        logLevel: 'warning',
        plugins: [{
            name: 'minitool-worker-stub',
            setup(buildApi) {
                buildApi.onResolve({ filter: /solverWorkerClient\.js$/ }, () => ({
                    path: path.join(ROOT, 'src/minitool/solverWorkerStub.js'),
                }));
                buildApi.onResolve({ filter: /browserStorage\.js$/ }, () => ({
                    path: path.join(ROOT, 'src/minitool/browserStorageStub.js'),
                }));
            },
        }],
    });
    return result.outputFiles[0].contents;
}

async function transformVendor(rel, extraPrefix = '') {
    const source = extraPrefix + read(rel);
    const result = await transform(source, {
        loader: 'js',
        target: ['es2017', 'chrome61'],
        minify: true,
        legalComments: 'none',
    });
    return Buffer.from(result.code, 'utf8');
}

function buildGameCss() {
    let css = read('src/ui/styles/game.css');
    css = css.replace(/:root\s*\{/g, '#view-game {');
    css = css.replace(/(^|\n)body\s*\{/g, '$1#view-game {');
    css = css.replace(/(^|\n)\.btn-primary,\s*\.btn-secondary\s*\{/g, '$1#view-game .btn-primary, #view-game .btn-secondary {');
    css = css.replace(/(^|\n)\.btn-primary:active,\s*\.btn-secondary:active\s*\{/g, '$1#view-game .btn-primary:active, #view-game .btn-secondary:active {');
    css = css.replace(/(^|\n)\.btn-primary\s*\{/g, '$1#view-game .btn-primary {');
    css = css.replace(/(^|\n)\.btn-secondary\s*\{/g, '$1#view-game .btn-secondary {');
    return css;
}

function buildCss() {
    const mainCss = read('src/ui/styles/main.css').replace(
        /url\((['"]?)\.\.\/\.\.\/\.\.\/assets\/fonts\/digital-7\.regular\.ttf\1\)/g,
        "url('./assets/fonts/digital-7.regular.woff2')"
    );
    const animationsCss = read('src/ui/styles/animations.css');
    const componentsCss = read('src/ui/styles/components.css');
    const keypadCss = read('src/ui/styles/keypad.css');
    const gameCss = buildGameCss();
    const extraCss = read('src/minitool/extra.css');
    return [mainCss, animationsCss, componentsCss, keypadCss, gameCss, extraCss].join('\n');
}

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
        c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function collectFiles(dir, base = dir, list = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.DS_Store' || entry.name.endsWith('.map')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            collectFiles(full, base, list);
        } else if (entry.isFile()) {
            list.push(path.relative(base, full).split(path.sep).join('/'));
        }
    }
    return list;
}

function createZip(dir, zipPath) {
    const files = collectFiles(dir).sort();
    if (!files.includes('index.html')) fail('index.html must be at zip root');
    const chunks = [];
    const central = [];
    let offset = 0;
    const now = new Date(2026, 11, 28, 0, 0, 0);
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
    const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

    for (const rel of files) {
        const data = fs.readFileSync(path.join(dir, rel));
        const crc = crc32(data);
        let method = 0;
        let comp = data;
        if (data.length > 0) {
            const deflated = zlib.deflateRawSync(data, { level: 9 });
            if (deflated.length < data.length) {
                method = 8;
                comp = deflated;
            }
        }
        const nameBuf = Buffer.from(rel, 'utf8');
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt16LE(dosTime, 10);
        local.writeUInt16LE(dosDate, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(comp.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);
        chunks.push(local, nameBuf, comp);

        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0);
        cen.writeUInt16LE(20, 4);
        cen.writeUInt16LE(20, 6);
        cen.writeUInt16LE(0x0800, 8);
        cen.writeUInt16LE(method, 10);
        cen.writeUInt16LE(dosTime, 12);
        cen.writeUInt16LE(dosDate, 14);
        cen.writeUInt32LE(crc, 16);
        cen.writeUInt32LE(comp.length, 20);
        cen.writeUInt32LE(data.length, 24);
        cen.writeUInt16LE(nameBuf.length, 28);
        cen.writeUInt16LE(0, 30);
        cen.writeUInt16LE(0, 32);
        cen.writeUInt16LE(0, 34);
        cen.writeUInt16LE(0, 36);
        cen.writeUInt32LE(0, 38);
        cen.writeUInt32LE(offset, 42);
        central.push(cen, nameBuf);
        offset += local.length + nameBuf.length + comp.length;
    }

    const centralBuf = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(centralBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    end.writeUInt16LE(0, 20);
    fs.mkdirSync(path.dirname(zipPath), { recursive: true });
    fs.writeFileSync(zipPath, Buffer.concat([...chunks, centralBuf, end]));
    return files;
}

async function main() {
    fs.rmSync(OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(path.join(OUT_DIR, 'assets/fonts'), { recursive: true });

    const appJs = await bundleApp();
    fs.writeFileSync(path.join(OUT_DIR, 'assets/app.js'), appJs);

    const threeSrc = read('src/lib/three.min.js').replace(/fetch/g, '__xhsOfflineFetch');
    const threeJs = await transform(
        'var __xhsOfflineFetch=function(){return Promise.reject(new Error("offline"));};\n' + threeSrc,
        { loader: 'js', target: ['es2017', 'chrome61'], minify: true, legalComments: 'none' }
    );
    fs.writeFileSync(path.join(OUT_DIR, 'assets/three.min.js'), Buffer.from(threeJs.code, 'utf8'));

    const vantaJs = await transformVendor('src/lib/vanta.cells.min.js');
    fs.writeFileSync(path.join(OUT_DIR, 'assets/vanta.cells.min.js'), vantaJs);

    fs.copyFileSync(
        path.join(ROOT, 'assets/fonts/digital-7.regular.woff2'),
        path.join(OUT_DIR, 'assets/fonts/digital-7.regular.woff2')
    );

    const css = buildCss();
    const template = read('src/minitool/index.template.html');
    const html = template.replace('/*__INLINE_CSS__*/', () => css);
    fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html, 'utf8');

    const htmlChecks = [
        ['type="module"', /\btype\s*=\s*["']module["']/i],
        ['inline event handler', /\son[a-z]+\s*=/i],
        ['javascript: URI', /javascript:/i],
        ['<base>', /<base\b/i],
        ['<form>', /<form\b/i],
        ['<iframe>', /<iframe\b/i],
        ['<object>', /<object\b/i],
        ['<audio>', /<audio\b/i],
        ['target="_blank"', /target\s*=\s*["']_blank["']/i],
        ['external URL', /https?:\/\//i],
        ['inline script body', /<script(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?<\/script>/i],
        ['absolute asset path', /(?:src|href)\s*=\s*["']\//i],
    ];
    for (const [name, re] of htmlChecks) {
        if (re.test(html)) fail(`index.html contains disallowed content: ${name}`);
    }
    if (/(^|[^-\w])gap\s*:/.test(css)) fail('Built CSS still contains flex/grid gap');
    if (/\binset\s*:/.test(css)) fail('Built CSS still contains inset');
    if (/url\(\s*['"]?https?:/i.test(css)) fail('Built CSS references external URL');
    for (const m of css.matchAll(/env\(safe-area-inset-(top|right|bottom|left)[^)]*\)/g)) {
        const before = css.slice(0, m.index);
        const guarded = new RegExp(`var\\(--safe-area-inset-${m[1]},\\s*$`).test(before);
        if (!guarded) fail(`Built CSS contains unguarded safe-area env(): ${m[0]}`);
    }
    if (/backdrop-filter/.test(css)) {
        if (!/-webkit-backdrop-filter\s*:/.test(css)) fail('Built CSS missing -webkit-backdrop-filter prefix');
        if (!/@supports/.test(css)) fail('Built CSS missing @supports fallback for backdrop-filter');
    }

    const files = collectFiles(OUT_DIR);
    for (const rel of files) {
        const ext = path.extname(rel).toLowerCase();
        if (!ALLOWED_EXT.has(ext)) fail(`Unsupported file type in package: ${rel}`);
        if (rel === 'index.html') continue;
        if (ext === '.js' || ext === '.css' || ext === '.json') {
            scanDisallowed(rel, fs.readFileSync(path.join(OUT_DIR, rel), 'utf8'));
        }
    }
    scanDisallowed('index.html', html);

    const totalUncompressed = files.reduce((sum, rel) => sum + fs.statSync(path.join(OUT_DIR, rel)).size, 0);
    console.log(`Built ${OUT_DIR}`);
    for (const rel of files.sort()) {
        const size = fs.statSync(path.join(OUT_DIR, rel)).size;
        console.log(`  ${rel}  ${size} bytes`);
    }
    console.log(`Text/asset total: ${totalUncompressed} bytes (${(totalUncompressed / 1024).toFixed(1)} KiB)`);

    if (wantZip) {
        const entries = createZip(OUT_DIR, ZIP_PATH);
        const zipSize = fs.statSync(ZIP_PATH).size;
        console.log(`ZIP: ${ZIP_PATH}  ${zipSize} bytes (${(zipSize / 1024).toFixed(1)} KiB), ${entries.length} entries`);
        console.log(`ZIP entries: ${entries.join(', ')}`);
        if (zipSize > 10 * 1024 * 1024) fail('ZIP exceeds 10 MiB limit');
    } else {
        console.log('Zip not created (pass --zip to package).');
    }
}

main().catch((err) => {
    console.error(`Build failed: ${err.message}`);
    process.exit(1);
});
