import GithubSlugger from "github-slugger";

/** 提取 hast 元素的纯文本（等价于 hast-util-to-string）。 */
function hastToString(node) {
	if (node == null) return "";
	if (typeof node === "string") return node;
	if ("value" in node && typeof node.value === "string") return node.value;
	if (Array.isArray(node.children)) {
		return node.children.map(hastToString).join("");
	}
	return "";
}

/**
 * Sätteri hast 插件：为没有 id 的标题生成与 rehype-slug 一致的锚点 id。
 *
 * Astro 自身的 heading-ids 插件在所有用户插件之后运行，届时会沿用这里写入的 id。
 */
export function hastSlug() {
	return () => {
		const slugger = new GithubSlugger();
		return {
			name: "slug",
			element: {
				filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
				visit(node, ctx) {
					if (node.properties?.id) return;
					ctx.setProperty(node, "id", slugger.slug(hastToString(node)));
				},
			},
		};
	};
}
