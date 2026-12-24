import { h } from "hastscript";

import plantumlThemeScript from "./plantuml-theme-switch.js?raw";
import {
	DIAGRAM_CONTAINER,
	DIAGRAM_WRAPPER,
	PLANTUML_CONTAINER,
	PLANTUML_IMAGE,
	PLANTUML_WRAPPER,
} from "./utils/diagramConstants.js";
import { extractText } from "./utils/extractText.js";
import { classList, copyTree, walk } from "./utils/satteri-helpers.js";

/**
 * Sätteri hast 插件：把 `div.plantuml-container`（由 mdast-plantuml 标记）改写为
 * 可交互的 `.plantuml-diagram-container`，并在每棵 tree 末尾注入一次客户端
 * 渲染脚本，负责主题切换、加载失败降级与缩放/全屏控制。
 */
export function hastPlantuml() {
	return {
		name: "hast-plantuml",
		after(root, ctx) {
			const tree = copyTree(root);
			let foundAny = false;
			let diagramIndex = 0;
			const usedIds = new Set();

			walk(tree, (node) => {
				if (node.type !== "element") return;
				const id = node.properties?.id;
				if (typeof id === "string") usedIds.add(id);
			});

			walk(tree, (node) => {
				if (
					node.type !== "element" ||
					node.tagName !== "div" ||
					!node.properties
				) {
					return;
				}
				if (!classList(node).includes("plantuml-container")) {
					return;
				}

				const props = node.properties;
				const lightSrc =
					props["data-plantuml-light"] || props.dataPlantumlLight || "";
				const darkSrc =
					props["data-plantuml-dark"] || props.dataPlantumlDark || lightSrc;
				let altText = props["data-plantuml-alt"] || props.dataPlantumlAlt || "";
				if (!altText) {
					altText = extractText(node).trim().slice(0, 200);
				}

				if (!lightSrc) {
					return;
				}

				let diagramId = `plantuml-${diagramIndex++}`;
				while (usedIds.has(diagramId)) {
					diagramId = `plantuml-${diagramIndex++}`;
				}
				usedIds.add(diagramId);

				const img = h("img", {
					class: PLANTUML_IMAGE,
					alt: altText || "PlantUML diagram",
					src: lightSrc,
					"data-light-src": lightSrc,
					"data-dark-src": darkSrc,
					loading: "lazy",
					decoding: "async",
				});

				const wrapper = h(
					"div",
					{
						class: `${DIAGRAM_WRAPPER} ${PLANTUML_WRAPPER}`,
						id: diagramId,
					},
					[img],
				);

				node.properties = {
					className: [DIAGRAM_CONTAINER, PLANTUML_CONTAINER],
				};
				node.children = [wrapper];

				foundAny = true;
			});

			if (!foundAny) return;

			const script = h(
				"script",
				{ type: "text/javascript" },
				plantumlThemeScript,
			);
			tree.children = [...(tree.children || []), script];
			ctx.replaceNode(root, tree);
		},
	};
}
