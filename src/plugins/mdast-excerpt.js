import { mdastToString, walk } from "./utils/satteri-helpers.js";

/**
 * Sätteri mdast 插件：取文章第一个不含图片的段落作为摘要，写入
 * `frontmatter.excerpt`。
 */
export function mdastExcerpt() {
	return {
		name: "mdast-excerpt",
		after(root, ctx) {
			let excerpt = "";
			for (const node of root.children ?? []) {
				if (node.type !== "paragraph" || node.data?.hName) {
					continue;
				}
				let hasImage = false;
				walk(node, (child) => {
					if (child.type === "image" || child.type === "imageReference") {
						hasImage = true;
						return false;
					}
				});
				if (hasImage) {
					continue;
				}
				excerpt = mdastToString(node);
				break;
			}
			ctx.data.astro.frontmatter.excerpt = excerpt;
		},
	};
}
