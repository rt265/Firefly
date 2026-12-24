import { copyTree } from "./utils/satteri-helpers.js";

/**
 * Sätteri mdast 插件：把 ```mermaid 代码块标记为 `div.mermaid-container`
 * （携带源码），具体的 SVG 渲染由 hast-mermaid 在 hast 阶段完成。
 */
export function mdastMermaid() {
	return {
		name: "mdast-mermaid",
		after(root, ctx) {
			let changed = false;
			const tree = copyTree(root);

			const transform = (node) => {
				if (node.type === "code" && node.lang?.toLowerCase() === "mermaid") {
					changed = true;
					const code = node.value;
					// 自定义节点类型 + data.hName 是 Sätteri 中 mdast 自定义元素的写法；
					// hChildren 保留源码文本，兼容 MDX 编译（防止属性丢失后无法提取源码）。
					return {
						type: "mermaid",
						position: node.position,
						data: {
							hName: "div",
							hProperties: {
								className: ["mermaid-container"],
								"data-mermaid-code": code,
							},
							hChildren: [{ type: "text", value: code }],
						},
					};
				}
				if (Array.isArray(node.children)) {
					node.children = node.children.map(transform);
				}
				return node;
			};

			transform(tree);
			if (changed) {
				ctx.replaceNode(root, tree);
			}
		},
	};
}
