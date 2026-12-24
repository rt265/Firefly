// 来自霞葉： https://kasuha.com/posts/fuwari-enhance-ep1/

/**
 * Sätteri hast 插件：加密 mailto 链接以保护邮箱地址免受爬虫抓取。
 *
 * @param {Object} options - 插件选项
 * @param {string} [options.method='base64'] - 编码方式: 'base64' or 'rot13'
 */
export default function hastEmailProtection(options = {}) {
	const { method = "base64" } = options;

	// Base64 编码函数
	const base64Encode = (str) => {
		return Buffer.from(str, "utf8").toString("base64");
	};

	// ROT13 编码函数
	const rot13Encode = (str) => {
		return str.replace(/[a-zA-Z]/g, (char) => {
			const start = char <= "Z" ? 65 : 97;
			return String.fromCharCode(
				((char.charCodeAt(0) - start + 13) % 26) + start,
			);
		});
	};

	// 根据选择的方法进行编码
	const encode = (str) => {
		return method === "rot13" ? rot13Encode(str) : base64Encode(str);
	};

	return {
		name: "email-protection",
		element: {
			filter: ["a"],
			visit(node, ctx) {
				// 检查是否是 mailto 链接
				const href = node.properties?.href;
				if (typeof href !== "string" || !href.startsWith("mailto:")) {
					return;
				}

				// 提取邮箱地址
				const email = href.replace("mailto:", "");
				const encodedEmail = encode(email);

				// 保留其余属性，改写 href 并附上编码后的邮箱
				ctx.setProperty(node, "href", "#");
				ctx.setProperty(node, "data-encoded-email", encodedEmail);
				ctx.setProperty(node, "data-encoded-email-method", method);
			},
		},
	};
}
