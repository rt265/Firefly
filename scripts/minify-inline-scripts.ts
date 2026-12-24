// 内联脚本压缩构建后脚本
// Astro 只压缩打包后的 script，is:inline 一律原样输出（连注释和缩进都在）。
// 这里在 astro build 之后扫一遍 dist/ 的 HTML，把内联 JS 过一遍 Oxc Minifier。
// 压缩会改变脚本内容，Astro CSP 只对处理过的脚本/样式生成哈希，因此还要同步
// 补全所有内联 <script>/<style> 的哈希（全站并集，保证 Swup 切页后新页面的
// 内联脚本/样式也能通过首次加载的 CSP），并把被压缩脚本的旧哈希替换为新哈希。

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";

import { glob } from "glob";
import { minifySync } from "oxc-minify";

import { resolveSiteRoot } from "./site-root";

// 同时处理实际存在的输出目录：Vercel 构建会生成 .vercel/output/static（部署产物）
// 和 dist（本地 preview 产物），两者都需要同步 CSP 哈希；
// Cloudflare Pages 上产物在 dist/client，本地在 dist。
function resolveOutputRoots(): string[] {
	const roots: string[] = [];
	if (existsSync(".vercel/output/static")) roots.push(".vercel/output/static");
	if (existsSync("dist/client")) {
		roots.push("dist/client");
	} else if (existsSync("dist")) {
		roots.push("dist");
	}
	return roots.length > 0 ? roots : [resolveSiteRoot()];
}

const minifyCache = new Map<string, string>();

// 只碰这几种 type（空 type 就是普通 JS）
const JS_TYPES = new Set([
	"",
	"text/javascript",
	"application/javascript",
	"module",
]);

type ScriptMatch = {
	/** 起始 `<` 的索引 */
	fullStart: number;
	/** `</script>` 之后第一个字符的索引（替换时的结束位置） */
	fullEnd: number;
	/** `<script` 和 `>` 之间的属性部分 */
	attrs: string;
	/** 标签体内容 */
	code: string;
};

/**
 * 找到从 start 位置 `<` 开始的这个标签的结束 `>` 之后的位置。
 * 跳过被引号包住的属性值（属性值里可能含 `<`、`>`，例如 expressive-code
 * 复制按钮的 data-code 属性里会有 `<SCRIPT>`、`<TARGET>` 这类字样）。
 */
function findTagEnd(html: string, start: number): number {
	let quote: string | null = null;
	for (let i = start + 1; i < html.length; i++) {
		const ch = html[i];
		if (quote) {
			if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
		} else if (ch === ">") {
			return i + 1;
		}
	}
	return -1;
}

/**
 * 按标签粒度扫描所有内联 <script> / <style>，而不是用正则贪婪/惰性匹配。
 * 属性值里出现的 `<SCRIPT>` 等不会被误判成标签开始。
 */
function findInlineElements(
	html: string,
	tagName: "script" | "style",
): ScriptMatch[] {
	const matches: ScriptMatch[] = [];
	const lower = html.toLowerCase();
	const n = html.length;
	const openRe = new RegExp(`^<${tagName}(?=[\\s>/])`, "i");
	const closeTag = `</${tagName}`;
	const tagOffset = tagName.length + 1;
	let i = 0;

	while (i < n) {
		const lt = html.indexOf("<", i);
		if (lt === -1) break;

		// 跳过 HTML 注释（注释里可能整段写着 <script>）
		if (html.startsWith("<!--", lt)) {
			const end = html.indexOf("-->", lt + 4);
			i = end === -1 ? n : end + 3;
			continue;
		}

		const tagEnd = findTagEnd(html, lt);
		if (tagEnd === -1) {
			// 畸形标签，前进一位避免死循环
			i = lt + 1;
			continue;
		}

		const tagText = html.slice(lt, tagEnd);

		if (openRe.test(tagText)) {
			// 自闭合标签没有内容
			if (tagText.endsWith("/>")) {
				i = tagEnd;
				continue;
			}

			const attrs = html.slice(lt + tagOffset, tagEnd - 1);
			const contentStart = tagEnd;
			const closeIdx = lower.indexOf(closeTag, contentStart);
			if (closeIdx === -1) break;
			const closeEnd = html.indexOf(">", closeIdx);
			if (closeEnd === -1) break;

			matches.push({
				fullStart: lt,
				fullEnd: closeEnd + 1,
				attrs,
				code: html.slice(contentStart, closeIdx),
			});
			i = closeEnd + 1;
			continue;
		}

		// 不是目标标签：整体跳过这个标签，避免检查其属性内部
		i = tagEnd;
	}

	return matches;
}

type CspHashAlgorithm = "sha256" | "sha384" | "sha512";

const CSP_META_RE =
	/(<meta http-equiv="content-security-policy" content=")([^"]*)(")/;

function cspHash(content: string, algorithm: CspHashAlgorithm): string {
	return `${algorithm}-${createHash(algorithm)
		.update(content, "utf8")
		.digest("base64")}`;
}

function findCspDirective(csp: string, directiveName: string): string | null {
	for (const segment of csp.split(";")) {
		const directive = segment.trim();
		if (
			directive === directiveName ||
			directive.startsWith(`${directiveName} `)
		) {
			return directive;
		}
	}
	return null;
}

function detectCspAlgorithm(
	csp: string,
	directiveName: string,
): CspHashAlgorithm {
	const directive = findCspDirective(csp, directiveName) ?? csp;
	const match = directive.match(/\bsha(256|384|512)-/);
	const bits = match?.[1] ?? "256";
	return `sha${bits}` as CspHashAlgorithm;
}

function addCspHashes(
	csp: string,
	directiveName: string,
	hashes: string[],
): string {
	if (hashes.length === 0) return csp;
	const directives = csp
		.split(";")
		.map((segment) => segment.trim())
		.filter((segment) => segment.length > 0);
	let found = false;
	for (let i = 0; i < directives.length; i++) {
		const directive = directives[i];
		if (
			directive !== directiveName &&
			!directive.startsWith(`${directiveName} `)
		) {
			continue;
		}
		const tokens = directive.split(/\s+/);
		// 浏览器在指令包含哈希时会忽略 'unsafe-inline'，此时不能再追加哈希
		if (tokens.includes("'unsafe-inline'")) return csp;
		found = true;
		const existing = new Set(tokens);
		for (const hash of hashes) {
			const token = `'${hash}'`;
			if (existing.has(token)) continue;
			tokens.push(token);
			existing.add(token);
		}
		directives[i] = tokens.join(" ");
		break;
	}
	if (!found) return csp;
	return `${directives.join(";")};`;
}

function syncCspHashes(
	html: string,
	hashReplacements: Map<string, string>,
	scriptHashes: string[],
	styleHashes: string[],
): string {
	const metaMatch = html.match(CSP_META_RE);
	if (!metaMatch) return html;
	let csp = metaMatch[2];
	for (const [oldHash, newHash] of hashReplacements) {
		csp = csp.split(`'${oldHash}'`).join(`'${newHash}'`);
	}

	const scriptDirective =
		findCspDirective(csp, "script-src-elem") !== null
			? "script-src-elem"
			: "script-src";
	const styleDirective =
		findCspDirective(csp, "style-src-elem") !== null
			? "style-src-elem"
			: "style-src";
	csp = addCspHashes(csp, scriptDirective, scriptHashes);
	csp = addCspHashes(csp, styleDirective, styleHashes);
	if (csp === metaMatch[2]) return html;
	return html.replace(
		CSP_META_RE,
		(_whole: string, prefix: string, _content: string, suffix: string) =>
			`${prefix}${csp}${suffix}`,
	);
}

/**
 * 判断某段 <script> 是否该压缩：
 * 外链的没有内容可压；type 不是 JS 的（application/ld+json、text/template、
 * Pagefind 的数据块之类）一律不碰。
 */
function shouldMinify(attrs: string): boolean {
	if (/\ssrc\s*=/i.test(attrs)) return false;
	const typeMatch = attrs.match(/\stype\s*=\s*["']?([^"'\s>]*)/i);
	const type = (typeMatch?.[1] ?? "").toLowerCase();
	return JS_TYPES.has(type);
}

function minifyInline(code: string, file: string): string {
	if (!code.trim()) return code;
	const cached = minifyCache.get(code);
	if (cached !== undefined) return cached;
	try {
		const result = minifySync("inline.js", code, {
			compress: { target: "es2022" },
			// 标识符不能改名：这些脚本处在全局作用域、彼此靠全局函数名互相调用
			// （如 MainGridLayout 的 setRandomSubtitle），改名会静默炸掉。
			mangle: false,
			codegen: true,
		});
		if (result.errors.length > 0) {
			throw new Error(result.errors.map((error) => error.message).join("; "));
		}
		// 压完不能出现 </script，否则会提前闭合标签
		if (/<\/script/i.test(result.code)) return code;
		minifyCache.set(code, result.code);
		return result.code;
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		console.warn(`   ⚠ Skipped a script in ${file}: ${message}`);
		return code;
	}
}

async function main() {
	console.log("🗜 Minifying inline scripts in dist/...");

	const roots = resolveOutputRoots();
	const htmlFiles = (
		await Promise.all(roots.map((root) => glob(`${root}/**/*.html`)))
	).flat();
	let savedBytes = 0;
	let touchedFiles = 0;
	let scriptCount = 0;
	const replacementsByFile = new Map<string, Map<string, string>>();

	for (const file of htmlFiles) {
		const html = await fs.readFile(file, "utf-8");
		const scripts = findInlineElements(html, "script");
		const cspMeta = html.match(CSP_META_RE);
		const hashAlgorithm = cspMeta
			? detectCspAlgorithm(cspMeta[2], "script-src")
			: "sha256";

		let fileSaved = 0;
		let output = html;
		const hashReplacements = new Map<string, string>();

		// 从后往前替换，避免前面的改动影响后面的索引
		for (let s = scripts.length - 1; s >= 0; s--) {
			const { fullStart, fullEnd, attrs, code } = scripts[s];
			// 短脚本的压缩收益很小，但每个脚本都会触发一次 Oxc 压缩调用。
			if (code.trim().length < 200 || !shouldMinify(attrs)) continue;
			const minified = minifyInline(code, file);
			if (minified === code) continue;
			scriptCount++;
			fileSaved +=
				Buffer.byteLength(code, "utf-8") - Buffer.byteLength(minified, "utf-8");
			if (cspMeta) {
				hashReplacements.set(
					cspHash(code, hashAlgorithm),
					cspHash(minified, hashAlgorithm),
				);
			}
			output =
				output.slice(0, fullStart) +
				`<script${attrs}>${minified}</script>` +
				output.slice(fullEnd);
		}

		if (fileSaved !== 0) {
			await fs.writeFile(file, output);
			savedBytes += fileSaved;
			touchedFiles++;
		}
		replacementsByFile.set(file, hashReplacements);
	}

	// Swup 切页会把其他页面的内联脚本与样式插入当前文档，而首次加载的 CSP 策略会持续生效；
	// 因此每个页面的 CSP 都需要包含全站所有内联脚本/样式的哈希。
	const globalScriptHashes = new Set<string>();
	const globalStyleHashes = new Set<string>();
	let scriptAlgorithm: CspHashAlgorithm = "sha256";
	let styleAlgorithm: CspHashAlgorithm = "sha256";
	let hasCspMeta = false;

	for (const file of htmlFiles) {
		const html = await fs.readFile(file, "utf-8");
		const metaMatch = html.match(CSP_META_RE);
		if (!metaMatch) continue;
		if (!hasCspMeta) {
			const scriptDirective =
				findCspDirective(metaMatch[2], "script-src-elem") !== null
					? "script-src-elem"
					: "script-src";
			const styleDirective =
				findCspDirective(metaMatch[2], "style-src-elem") !== null
					? "style-src-elem"
					: "style-src";
			scriptAlgorithm = detectCspAlgorithm(metaMatch[2], scriptDirective);
			styleAlgorithm = detectCspAlgorithm(metaMatch[2], styleDirective);
			hasCspMeta = true;
		}
		for (const script of findInlineElements(html, "script")) {
			if (shouldMinify(script.attrs)) {
				globalScriptHashes.add(cspHash(script.code, scriptAlgorithm));
			}
		}
		for (const style of findInlineElements(html, "style")) {
			globalStyleHashes.add(cspHash(style.code, styleAlgorithm));
		}
	}

	const scriptHashes = [...globalScriptHashes];
	const styleHashes = [...globalStyleHashes];
	if (scriptHashes.length > 0 || styleHashes.length > 0) {
		for (const file of htmlFiles) {
			const html = await fs.readFile(file, "utf-8");
			const nextOutput = syncCspHashes(
				html,
				replacementsByFile.get(file) ?? new Map<string, string>(),
				scriptHashes,
				styleHashes,
			);
			if (nextOutput !== html) {
				await fs.writeFile(file, nextOutput);
			}
		}
	}

	const savedKiB = (savedBytes / 1024).toFixed(1);
	console.log(
		`✨ Minified ${scriptCount} inline scripts in ${touchedFiles}/${htmlFiles.length} HTML files, saved ${savedKiB} KiB`,
	);
}

main().catch((err) => {
	console.error("❌ Inline script minification failed:", err);
	process.exit(1);
});
