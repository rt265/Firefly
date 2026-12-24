import { createNodeEngine } from "@mermanjs/node-wasm";
import { assertSelfContainedSvgForDom } from "@mermanjs/web";
import { h } from "hastscript";
import { htmlToHast } from "satteri";

import {
	DIAGRAM_CONTAINER,
	DIAGRAM_WRAPPER,
	MERMAID_CONTAINER,
	MERMAID_ERROR,
	MERMAID_FALLBACK_CODE,
	MERMAID_SVG_DARK,
	MERMAID_SVG_LIGHT,
	MERMAID_WRAPPER,
} from "./utils/diagramConstants.js";
import { extractText } from "./utils/extractText.js";
import { classList, copyTree, walk } from "./utils/satteri-helpers.js";

/**
 * 构建期复用的 Merman 渲染引擎。
 *
 * 这里使用官方的 Node transport（@mermanjs/node-wasm），而不是浏览器包 @mermanjs/web：
 * 后者会通过 assertBrowserRuntime() 主动拒绝 Node/Deno/Bun 运行时，而本项目的 Mermaid
 * 渲染发生在 Astro 构建期的服务端进程中（本地是 Node，Vercel 上是 Bun）。
 * 两个包的 SVG 输出经逐字节比对完全一致。
 */
const mermanEngine = await createNodeEngine();

/**
 * 移除 SVG 内联 style 中的 max-width 限制，
 * 使图表能根据容器宽度自适应缩放
 */
function removeSvgMaxWidth(svg) {
	return svg.replace(/(<svg[^>]*style="[^"]*?)max-width:\s*[^;]+;?/, "$1");
}

/**
 * 渲染单个主题的 SVG
 *
 * @param {string} mermaidCode - Mermaid 图表源码
 * @param {string} preset - merman 主题预设名
 * @param {"light" | "dark"} appearance - 主题外观
 * @param {string} diagramId - SVG 的 diagram_id
 * @returns {string}
 */
function renderThemedSvg(mermaidCode, preset, appearance, diagramId) {
	return mermanEngine.renderSvgSync(mermaidCode, {
		optionsJson: JSON.stringify({
			version: 4,
			theme: { preset, appearance },
			svg: { diagram_id: diagramId, pipeline: "parity" },
		}),
	});
}

function buildMermaidSvgs(mermaidCode, themeConfig, diagramIndex) {
	const lightSvg = renderThemedSvg(
		mermaidCode,
		themeConfig.lightTheme,
		"light",
		`mermaid-${diagramIndex}-light`,
	);
	const darkSvg = renderThemedSvg(
		mermaidCode,
		themeConfig.darkTheme,
		"dark",
		`mermaid-${diagramIndex}-dark`,
	);

	assertSelfContainedSvgForDom(lightSvg);
	assertSelfContainedSvgForDom(darkSvg);

	return {
		lightSvg: removeSvgMaxWidth(lightSvg),
		darkSvg: removeSvgMaxWidth(darkSvg),
	};
}

/**
 * 在构建时将 Mermaid 源码渲染为浅色和深色两套静态 SVG。
 *
 * 输入为 mdast-mermaid 生成的 `div.mermaid-container`（mdast 阶段标记），
 * 输出为 `.diagram-container.mermaid-container` 元素。
 *
 * @param {object} [options] - 配置选项
 * @param {string} [options.lightTheme] - 亮色主题名
 * @param {string} [options.darkTheme] - 暗色主题名
 */
export function hastMermaid(options = {}) {
	const themeConfig = {
		lightTheme: options.lightTheme || "studio",
		darkTheme: options.darkTheme || "studio",
	};

	return {
		name: "hast-mermaid",
		after(root, ctx) {
			const tree = copyTree(root);
			let diagramIndex = 0;
			let changed = false;

			walk(tree, (node) => {
				if (
					node.type !== "element" ||
					node.tagName !== "div" ||
					!node.properties
				) {
					return;
				}
				if (!classList(node).includes("mermaid-container")) {
					return;
				}

				// 优先使用 data-mermaid-code 属性，为空时从子节点文本提取（MDX 兼容）
				let mermaidCode =
					node.properties["data-mermaid-code"] ??
					node.properties.dataMermaidCode ??
					"";
				if (!mermaidCode) {
					mermaidCode = extractText(node).trim();
				}

				let lightSvg;
				let darkSvg;
				try {
					({ lightSvg, darkSvg } = buildMermaidSvgs(
						mermaidCode,
						themeConfig,
						diagramIndex,
					));
					diagramIndex += 1;
				} catch (e) {
					const preview =
						mermaidCode.length > 200
							? `${mermaidCode.slice(0, 200)}…[truncated]`
							: mermaidCode;
					if (process.env.NODE_ENV === "development") {
						console.error("[hast-mermaid] Render failed:", e, preview);
					} else {
						console.error(
							"[hast-mermaid] Render failed:",
							e instanceof Error ? e.message : String(e),
						);
					}
					node.properties = {
						className: [DIAGRAM_CONTAINER, MERMAID_CONTAINER],
					};
					node.children = [
						h("div", { class: MERMAID_ERROR }, [
							h("p", {}, "Mermaid 图表渲染失败，请检查图表语法是否正确"),
							h("pre", { class: MERMAID_FALLBACK_CODE }, mermaidCode),
						]),
					];
					changed = true;
					return;
				}

				// 替换为静态 SVG（浅色 + 深色双版本，CSS 控制显示）。
				// 用 htmlToHast 把 SVG 字符串解析成 element 节点，而不是塞进 { type: "raw" }：
				// MDX 的 hast-util-to-estree 不支持 raw 节点（会抛 "Cannot handle unknown node `raw`"），
				// 解析成元素后 MDX / Markdown 两条渲染管线都能正常输出。
				node.properties = {
					className: [DIAGRAM_CONTAINER, MERMAID_CONTAINER],
				};
				const lightChildren = htmlToHast(lightSvg, { fragment: true }).children;
				const darkChildren = htmlToHast(darkSvg, { fragment: true }).children;
				node.children = [
					h("div", { class: `${DIAGRAM_WRAPPER} ${MERMAID_WRAPPER}` }, [
						h("div", { class: MERMAID_SVG_LIGHT }, lightChildren),
						h("div", { class: MERMAID_SVG_DARK }, darkChildren),
					]),
				];
				changed = true;
			});

			if (changed) {
				ctx.replaceNode(root, tree);
			}
		},
	};
}
