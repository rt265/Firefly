import { GithubCardComponent } from "./github-card-component.mjs";
import { copyTree } from "./utils/satteri-helpers.js";

/**
 * Sätteri hast 插件：把 `::github{repo="owner/repo"}` 指令渲染出的
 * `<github repo="...">` 元素替换为 GitHub 仓库卡片。
 *
 * 对应原先的 `rehype-components` + `GithubCardComponent`。
 */
export function hastGithubCard() {
	return {
		name: "hast-github-card",
		after(root, ctx) {
			const tree = copyTree(root);
			let changed = false;
			const context = { tree };

			const visit = (node) => {
				if (!Array.isArray(node.children)) return;
				for (let index = 0; index < node.children.length; index++) {
					const child = node.children[index];
					if (child?.type === "element" && child.tagName === "github") {
						const returned = GithubCardComponent(
							child.properties || {},
							child.children || [],
							context,
						);
						if (returned != null) {
							const list = Array.isArray(returned) ? returned : [returned];
							node.children.splice(index, 1, ...list);
							index += list.length - 1;
							changed = true;
						}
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
