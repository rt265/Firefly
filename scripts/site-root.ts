import { existsSync } from "node:fs";

export function resolveSiteRoot(): string {
	if (existsSync("dist/client")) {
		return "dist/client";
	}

	if (existsSync("dist")) {
		return "dist";
	}

	if (existsSync(".vercel/output/static")) {
		return ".vercel/output/static";
	}

	return "dist";
}
