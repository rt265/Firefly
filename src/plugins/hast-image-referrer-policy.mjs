/**
 * Sätteri hast 插件：为文章内容中的图片添加 referrerpolicy="no-referrer"，
 * 仅处理 src 主机名匹配 noReferrerDomains（支持 * 通配符）的图片。
 *
 * @param {Object} options
 * @param {string[]} [options.domains] - 需要加 no-referrer 的域名模式列表
 */
export default function hastImageReferrerPolicy(options = {}) {
	const domains = options.domains || [];
	if (domains.length === 0) {
		return { name: "image-referrer-policy", after() {} };
	}

	function matchesDomain(urlStr) {
		if (typeof urlStr !== "string" || !urlStr.startsWith("http")) return false;
		try {
			const hostname = new URL(urlStr).hostname;
			return domains.some((pattern) => {
				// 先完整转义正则元字符，再把用户写的 * 通配符还原为 .*
				const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				const regexPattern = escaped.replace(/\\\*/g, ".*");
				return new RegExp(`^${regexPattern}$`).test(hostname);
			});
		} catch {
			return false;
		}
	}

	return {
		name: "image-referrer-policy",
		element: {
			filter: ["img"],
			visit(node, ctx) {
				if (
					node.properties?.referrerPolicy ||
					node.properties?.referrerpolicy
				) {
					return;
				}
				const src = node.properties?.src;
				if (matchesDomain(src)) {
					ctx.setProperty(node, "referrerPolicy", "no-referrer");
				}
			},
		},
	};
}
