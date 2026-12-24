import { buildUrl, encodePlantUML, injectTheme } from "./plantuml-encoder.js";
import { copyTree } from "./utils/satteri-helpers.js";

/**
 * @typedef {Object} RemarkPlantumlOptions
 * @property {boolean} [enable=true] 是否启用 PlantUML 处理，false 时 plantuml 代码块原样交给下游处理
 * @property {string} [server="https://www.plantuml.com/plantuml"] PlantUML 服务器地址
 * @property {string} [lightTheme=""] 亮色模式注入的 PlantUML 主题名，空串不注入
 * @property {string} [darkTheme=""] 暗色模式注入的 PlantUML 主题名，空串不注入
 */

/** @type {RemarkPlantumlOptions} */
const DEFAULT_OPTIONS = {
	enable: true,
	server: "https://www.plantuml.com/plantuml",
	lightTheme: "",
	darkTheme: "",
};

/**
 * Sätteri mdast 插件：识别 ```plantuml 代码块并转换为携带双主题 URL 数据的
 * `div.plantuml-container` 自定义节点，由 hast-plantuml 在 hast 阶段渲染。
 *
 * @param {RemarkPlantumlOptions} [options] 插件选项
 */
export function mdastPlantuml(options = {}) {
	const config = { ...DEFAULT_OPTIONS, ...options };

	return {
		name: "mdast-plantuml",
		after(root, ctx) {
			if (config.enable === false) {
				return;
			}

			let changed = false;
			const tree = copyTree(root);

			const transform = (node) => {
				const lang =
					typeof node.lang === "string" ? node.lang.toLowerCase() : "";
				if (node.type === "code" && lang === "plantuml") {
					const code = typeof node.value === "string" ? node.value : "";
					if (code.trim()) {
						const lightSource = injectTheme(code, config.lightTheme);
						const darkSource = injectTheme(code, config.darkTheme);

						const lightUrl = buildUrl(
							config.server,
							encodePlantUML(lightSource),
						);
						const darkUrl =
							darkSource === lightSource
								? lightUrl
								: buildUrl(config.server, encodePlantUML(darkSource));

						changed = true;
						return {
							type: "plantuml",
							position: node.position,
							data: {
								hName: "div",
								hProperties: {
									className: ["plantuml-container"],
									"data-plantuml-light": lightUrl,
									"data-plantuml-dark": darkUrl,
									"data-plantuml-alt": code.slice(0, 200),
								},
								hChildren: [{ type: "text", value: code }],
							},
						};
					}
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
