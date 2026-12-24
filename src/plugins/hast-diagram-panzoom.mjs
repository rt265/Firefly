import { h } from "hastscript";

import clientScript from "./diagram-panzoom-script.js?raw";
import { DIAGRAM_CONTAINER } from "./utils/diagramConstants.js";
import { classList, copyTree, walk } from "./utils/satteri-helpers.js";

/**
 * 共享图表交互 Sätteri hast 插件
 *
 * 为 .diagram-container 注入 pan-zoom、全屏控制等客户端交互脚本。
 * 共享 CSS 位于 markdown-extend.styl（.diagram-controls / .diagram-ctrl-btn / .diagram-fs-* 等）。
 *
 * Mermaid 和 PlantUML 的插件各自负责渲染内容，
 * 本插件只负责为它们统一添加交互能力。
 *
 * 只在树里真正含图表容器时注入（本插件位于 hastMermaid/hastPlantuml 之后，
 * 此时图表容器已生成），避免无图表的文章背负 ~10KB 内联脚本。
 */
export function hastDiagramPanZoom() {
	return {
		name: "diagram-pan-zoom",
		after(root, ctx) {
			let hasDiagram = false;
			walk(root, (node) => {
				if (
					node.type === "element" &&
					classList(node).includes(DIAGRAM_CONTAINER)
				) {
					hasDiagram = true;
					return false;
				}
			});
			if (!hasDiagram) return;

			const tree = copyTree(root);
			const script = h("script", { type: "text/javascript" }, clientScript);
			tree.children = [...(tree.children || []), script];
			ctx.replaceNode(root, tree);
		},
	};
}
