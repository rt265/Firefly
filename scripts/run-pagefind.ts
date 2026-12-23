// 在 astro build 之后运行 Pagefind。
// 索引必须输出到实际部署目录（Vercel/ESA 为 dist，Cloudflare Pages 为 dist/client）。
// Vercel 适配器会额外生成 .vercel/output/static 副本，若存在则同步一份索引过去。

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { resolveSiteRoot } from "./site-root";

const VERCEL_STATIC_DIR = ".vercel/output/static";

const siteRoot = resolveSiteRoot();

const result = spawnSync("pagefind", ["--site", siteRoot], {
	stdio: "inherit",
	// Windows 下 .bin 里是 .cmd 包装，需要 shell 才能解析到
	shell: process.platform === "win32",
});
if (result.status !== 0) {
	process.exit(result.status ?? 1);
}

if (
	existsSync(VERCEL_STATIC_DIR) &&
	path.resolve(siteRoot) !== path.resolve(VERCEL_STATIC_DIR)
) {
	const pagefindOutput = path.join(siteRoot, "pagefind");
	const vercelOutput = path.join(VERCEL_STATIC_DIR, "pagefind");
	if (existsSync(pagefindOutput)) {
		rmSync(vercelOutput, { recursive: true, force: true });
		cpSync(pagefindOutput, vercelOutput, { recursive: true });
	}
}
