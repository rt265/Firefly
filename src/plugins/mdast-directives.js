import { h } from "hastscript";

import { copyTree } from "./utils/satteri-helpers.js";

const ADMONITION_TYPES = [
	"note",
	"tip",
	"important",
	"warning",
	"caution",
	"abstract",
	"summary",
	"tldr",
	"info",
	"todo",
	"success",
	"check",
	"done",
	"question",
	"help",
	"faq",
	"attention",
	"failure",
	"missing",
	"fail",
	"danger",
	"error",
	"bug",
	"example",
	"quote",
	"cite",
];

/**
 * Sätteri mdast 插件：把 Sätteri 的 `features.directive` 解析出的指令节点转换为下游可识别的元素。
 *
 * - Admonition 容器指令（`:::note` 等）转为带 `[!TYPE]` 首段的 blockquote，
 *   交给 satteri-callouts 渲染；
 * - 其他指令挂上 `data.hName` / `data.hProperties`，由 mdast→hast 输出为自定义标签
 *   （如 `::github{repo=...}` → `<github repo="...">`）。
 */
export function mdastDirectives() {
	return {
		name: "mdast-directives",
		after(root, ctx) {
			const tree = copyTree(root);
			let changed = false;

			const visitNode = (node, parent, index) => {
				if (
					node.type === "containerDirective" ||
					node.type === "leafDirective" ||
					node.type === "textDirective"
				) {
					// 正文中的「12:30」会被解析为无 label、无属性的 textDirective，
					// 直接转标签会生成 <30> 这样的非法元素，这里还原为文本。
					if (
						node.type === "textDirective" &&
						!node.children?.length &&
						Object.keys(node.attributes || {}).length === 0 &&
						parent &&
						typeof index === "number"
					) {
						parent.children[index] = {
							type: "text",
							value: `:${node.name}`,
							position: node.position,
						};
						changed = true;
						return;
					}

					const name = node.name ? node.name.toLowerCase() : "";

					// 检查是否是 Admonition 类型
					// 仅对 containerDirective 进行 Admonition 转换
					if (
						node.type === "containerDirective" &&
						ADMONITION_TYPES.includes(name)
					) {
						const type = name.toUpperCase();

						// 处理 label (自定义标题)
						const firstChild = node.children[0];
						if (firstChild?.data?.directiveLabel) {
							// 如果有 label，注入 [!TYPE] 到 label 开头
							if (
								firstChild.children.length > 0 &&
								firstChild.children[0].type === "text"
							) {
								firstChild.children[0].value = `[!${type}] ${firstChild.children[0].value}`;
							} else {
								firstChild.children.unshift({
									type: "text",
									value: `[!${type}] `,
								});
							}
						} else {
							// 没有 label，插入包含 [!TYPE] 的新段落作为第一个子节点
							node.children.unshift({
								type: "paragraph",
								children: [{ type: "text", value: `[!${type}]` }],
							});
						}

						// 转换为 Blockquote
						const blockquote = {
							type: "blockquote",
							children: node.children,
							data: { hName: "blockquote" },
							position: node.position,
						};
						if (parent && typeof index === "number") {
							parent.children[index] = blockquote;
						}
						changed = true;
						// 继续遍历子节点，处理嵌套的指令
						for (let i = 0; i < blockquote.children.length; i++) {
							visitNode(blockquote.children[i], blockquote, i);
						}
						return;
					}

					// 其他 Directive，转换为自定义 HTML 标签
					const data = node.data || {};
					node.data = data;
					node.attributes = node.attributes || {};

					// Add specific attributes for directive labels
					if (
						node.children?.length > 0 &&
						node.children[0].data?.directiveLabel
					) {
						node.attributes["has-directive-label"] = true;
					}

					const hast = h(node.name, node.attributes);
					data.hName = hast.tagName;
					data.hProperties = hast.properties;
					changed = true;
				}

				if (Array.isArray(node.children)) {
					for (let i = 0; i < node.children.length; i++) {
						visitNode(node.children[i], node, i);
					}
				}
			};

			visitNode(tree, null, undefined);
			if (changed) {
				ctx.replaceNode(root, tree);
			}
		},
	};
}
