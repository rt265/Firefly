/**
 * 邮箱链接 base64 加密工具，防止爬虫直接抓取邮箱地址。
 *
 * 用法（与 Profile / 横幅链接 / Markdown 内容一致）：
 * - 渲染时：href 用 "#"，data-encoded-email 用 encodeMailto(url) 的返回值；
 * - 点击时：由 initEmailLinkProtection 注册的委托监听解码并跳转。
 */

// 加密邮箱（去掉 "mailto:" 前缀后 base64 编码，SSR 侧使用）
export function encodeMailto(url: string): string {
	return Buffer.from(url.replace("mailto:", "")).toString("base64");
}

function decodeEmail(
	encoded: string,
	method: string | undefined,
): string | null {
	try {
		if (method === "rot13") {
			return encoded.replace(/[a-zA-Z]/g, (char) => {
				const start = char <= "Z" ? 65 : 97;
				return String.fromCharCode(
					((char.charCodeAt(0) - start + 13) % 26) + start,
				);
			});
		}
		return new TextDecoder().decode(
			Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
		);
	} catch {
		return null;
	}
}

// 邮箱链接的点击处理（委托到 document，切换页面后无需重新绑定）
export function initEmailLinkProtection(): void {
	if (typeof document === "undefined") return;
	document.addEventListener("click", (event) => {
		if (!(event.target instanceof Element)) return;
		const link = event.target.closest("a[data-encoded-email]");
		if (!(link instanceof HTMLAnchorElement)) return;
		const encodedEmail = link.getAttribute("data-encoded-email");
		if (!encodedEmail) return;
		const decodedEmail = decodeEmail(
			encodedEmail,
			link.dataset.encodedEmailMethod,
		);
		if (!decodedEmail) return;
		event.preventDefault();
		link.href = `mailto:${decodedEmail}`;
		link.removeAttribute("data-encoded-email");
		link.removeAttribute("data-encoded-email-method");
		window.location.href = link.href;
	});
}
