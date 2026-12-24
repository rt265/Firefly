import getReadingTime from "reading-time";

import { mdastToString } from "./utils/satteri-helpers.js";

/**
 * Sätteri mdast 插件：统计全文字数与预计阅读时间，写入
 * `frontmatter.minutes` / `frontmatter.words`。
 */
export function mdastReadingTime() {
	return {
		name: "mdast-reading-time",
		after(root, ctx) {
			const readingTime = getReadingTime(mdastToString(root));
			ctx.data.astro.frontmatter.minutes = Math.max(
				1,
				Math.round(readingTime.minutes),
			);
			ctx.data.astro.frontmatter.words = readingTime.words;
		},
	};
}
