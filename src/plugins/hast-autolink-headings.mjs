/**
 * Sätteri hast 插件：为带 id 的标题追加指向自身的 `#` 锚点链接。
 *
 * 对应原先的 `rehype-autolink-headings`（behavior: "append"）。
 */
export function hastAutolinkHeadings() {
	return {
		name: "autolink-headings",
		element: {
			filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
			visit(node, ctx) {
				const id = node.properties?.id;
				if (typeof id !== "string" || id.length === 0) return;
				ctx.appendChild(node, {
					type: "element",
					tagName: "a",
					properties: {
						className: ["anchor"],
						href: `#${id}`,
					},
					children: [
						{
							type: "element",
							tagName: "span",
							properties: {
								className: ["anchor-icon"],
								"data-pagefind-ignore": true,
							},
							children: [{ type: "text", value: "#" }],
						},
					],
				});
			},
		},
	};
}
