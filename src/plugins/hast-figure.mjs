import { h } from "hastscript";

import { shouldAddNoReferrer } from "../utils/image-utils.ts";
import { copyTree, walk } from "./utils/satteri-helpers.js";

/**
 * Sätteri hast 插件：将带有 alt 文本的独立图片转换为包含 figcaption 的
 * figure 元素；同时为命中 no-referrer 域名的图片补上 referrerpolicy。
 *
 * @returns {object} Sätteri hast 插件定义
 */
export default function hastFigure() {
	const createFigure = (imgProps) =>
		h("figure", [h("img", { ...imgProps }), h("figcaption", imgProps.alt)]);

	const inlineParents = new Set([
		"a",
		"span",
		"em",
		"strong",
		"b",
		"i",
		"code",
		"small",
		"sub",
		"sup",
		"del",
		"ins",
		"mark",
		"label",
	]);

	const isCandidateImage = (node) => {
		if (node.type !== "element" || node.tagName !== "img") return false;
		const classNames = Array.isArray(node.properties?.className)
			? node.properties.className
			: typeof node.properties?.className === "string"
				? node.properties.className.split(/\s+/)
				: [];
		if (classNames.includes("plantuml-image")) return false;
		const alt = node.properties?.alt;
		return Boolean(alt && String(alt).trim());
	};

	return {
		name: "figure",
		after(root, ctx) {
			const tree = copyTree(root);
			let changed = false;

			// 行内图片也可能需要 referrerpolicy，但不转换成 figure
			walk(tree, (node) => {
				if (node.type !== "element" || node.tagName !== "img") {
					return;
				}
				const imgProps = { ...node.properties };
				if (imgProps.src && shouldAddNoReferrer(imgProps.src)) {
					if (imgProps.referrerpolicy !== "no-referrer") {
						imgProps.referrerpolicy = "no-referrer";
						changed = true;
					}
				}
				node.properties = imgProps;
			});

			// 只转换独占段落的图片，避免 <p> 被 <center>/<figure> 劈开
			const visit = (node) => {
				if (!Array.isArray(node.children)) return;
				for (let index = 0; index < node.children.length; index++) {
					const child = node.children[index];
					if (child?.type !== "element") {
						visit(child);
						continue;
					}

					let imgNode;
					if (
						child.tagName === "p" &&
						child.children.length === 1 &&
						child.children[0]?.type === "element" &&
						child.children[0].tagName === "img"
					) {
						imgNode = child.children[0];
					} else if (
						child.tagName === "img" &&
						node.tagName !== "p" &&
						node.tagName !== "figure" &&
						!inlineParents.has(node.tagName)
					) {
						imgNode = child;
					}

					if (imgNode && isCandidateImage(imgNode)) {
						node.children[index] = createFigure(imgNode.properties);
						changed = true;
						continue;
					}
					visit(child);
				}
			};

			visit(tree);
			if (changed) {
				ctx.replaceNode(root, tree);
			}
		},
	};
}
