/**
 * 安全地把 HTML 写入 DOM。
 * 优先使用原生 Sanitizer API（Element.setHTML），缺失时按需加载 DOMPurify 兜底。
 */

export interface SafeHtmlConfig {
	elements: string[];
	attributes: string[];
}

/** 动态与 Memos 富文本允许的元素与属性 */
export const DYNAMIC_HTML_CONFIG: SafeHtmlConfig = {
	elements: [
		"a",
		"b",
		"blockquote",
		"br",
		"cite",
		"code",
		"del",
		"details",
		"div",
		"em",
		"figcaption",
		"figure",
		"h1",
		"h2",
		"h3",
		"h4",
		"h5",
		"h6",
		"hr",
		"i",
		"img",
		"input",
		"kbd",
		"li",
		"mark",
		"ol",
		"p",
		"pre",
		"s",
		"span",
		"strong",
		"sub",
		"summary",
		"sup",
		"table",
		"tbody",
		"td",
		"tfoot",
		"th",
		"thead",
		"tr",
		"u",
		"ul",
	],
	attributes: [
		"align",
		"alt",
		"checked",
		"cite",
		"class",
		"colspan",
		"datetime",
		"decoding",
		"dir",
		"disabled",
		"height",
		"href",
		"lang",
		"loading",
		"referrerpolicy",
		"rel",
		"rowspan",
		"src",
		"start",
		"target",
		"title",
		"type",
		"width",
	],
};

/** Pagefind 结果高亮只允许 <mark> */
export const HIGHLIGHT_HTML_CONFIG: SafeHtmlConfig = {
	elements: ["mark"],
	attributes: [],
};

interface SanitizerConfig {
	elements: string[];
	attributes: string[];
}

interface SetHTMLResultOptions {
	sanitizer?: SanitizerConfig;
}

type ElementWithSetHTML = Element & {
	setHTML?: (html: string, options?: SetHTMLResultOptions) => void;
};

const pendingTokens = new WeakMap<Element, number>();

/**
 * 清洗并写入 HTML。
 * 同一元素上的并发调用只保留最后一次结果。
 */
export async function setSafeHTML(
	el: Element,
	html: string,
	config: SafeHtmlConfig,
): Promise<void> {
	const token = (pendingTokens.get(el) ?? 0) + 1;
	pendingTokens.set(el, token);

	const sanitizer: SanitizerConfig = {
		elements: [...config.elements],
		attributes: [...config.attributes],
	};

	const target = el as ElementWithSetHTML;
	if (typeof target.setHTML === "function") {
		target.setHTML(html, { sanitizer });
		return;
	}

	const DOMPurify = (await import("dompurify")).default;
	if (pendingTokens.get(el) !== token) return;

	const sanitized = DOMPurify.sanitize(html, {
		ALLOWED_TAGS: sanitizer.elements,
		ALLOWED_ATTR: sanitizer.attributes,
		ALLOW_ARIA_ATTR: false,
		ALLOW_DATA_ATTR: false,
		KEEP_CONTENT: false,
		RETURN_TRUSTED_TYPE: true,
	});
	el.innerHTML = sanitized as unknown as string;
}

/**
 * Svelte action：把 Pagefind 高亮片段清洗后写入节点。
 */
export function safeHighlight(
	node: HTMLElement,
	html: string,
): { update: (html: string) => void; destroy: () => void } {
	void setSafeHTML(node, html, HIGHLIGHT_HTML_CONFIG);
	return {
		update(next: string): void {
			void setSafeHTML(node, next, HIGHLIGHT_HTML_CONFIG);
		},
		destroy(): void {
			pendingTokens.delete(node);
		},
	};
}
