/**
 * Sätteri hast 插件：将指向本站的绝对 URL（例如 https://example.com/posts/xxx/）
 * 归一化为根相对路径（/posts/xxx/），让 astro-smart-links 能按站内链接处理。
 *
 * @param {Object} options
 * @param {string} [options.siteUrl] - 站点 URL
 */
export default function hastNormalizeSiteLinks(options = {}) {
	const siteUrl = options.siteUrl || "";
	let siteOrigin = "";
	try {
		siteOrigin = new URL(siteUrl).origin;
	} catch (_e) {
		/* ignore */
	}

	if (!siteOrigin) {
		return { name: "normalize-site-links", after() {} };
	}

	return {
		name: "normalize-site-links",
		element: {
			filter: ["a"],
			visit(node, ctx) {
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

				ctx.setProperty(
					node,
					"href",
					`${url.pathname}${url.search}${url.hash}`,
				);
			},
		},
	};
}
