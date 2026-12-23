import { visit } from "unist-util-visit";

/**
 * 将指向本站的绝对 URL（例如 https://example.com/posts/xxx/）
 * 归一化为根相对路径（/posts/xxx/），让 astro-smart-links 能按站内链接处理：
 * 不显示外链图标，并参与构建后的断链检测。
 *
 * @param {Object} options
 * @param {string} [options.siteUrl] - 站点 URL
 * @returns {Function} rehype transformer
 */
export default function rehypeNormalizeSiteLinks(options = {}) {
	const siteUrl = options.siteUrl || "";
	let siteOrigin = "";
	try {
		siteOrigin = new URL(siteUrl).origin;
	} catch (_e) {
		/* ignore */
	}

	if (!siteOrigin) return () => {};

	return (tree) => {
		visit(tree, "element", (node) => {
			if (node.tagName !== "a") return;

			const href = node.properties?.href;
			if (typeof href !== "string") return;
			if (!/^https?:\/\//i.test(href)) return;

			let url;
			try {
				url = new URL(href);
			} catch (_e) {
				return;
			}

			if (url.origin !== siteOrigin) return;

			node.properties.href = `${url.pathname}${url.search}${url.hash}`;
		});
	};
}
