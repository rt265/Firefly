/**
 * Sätteri 插件共用的小工具。
 *
 * Sätteri 的 `before` / `after` hook 拿到的树是只读的（节点可能是懒加载的
 * stub），需要大规模重构树时，先 {@link copyTree} 成普通对象，在副本上随意
 * 修改，再通过 `ctx.replaceNode(root, tree)` 一次性写回。
 */

/**
 * 深拷贝一棵 mdast/hast 树，得到可直接改写的普通对象。
 *
 * 旧版 Sätteri 的 hook 节点是带内部 `_` 前缀句柄的 stub，这些字段不是树的一部分，
 * 需要剔除；普通对象上的所有字段（包括 MDX 的 `data._mdxExplicitJsx`）保留。
 */
export function copyTree(value) {
	if (Array.isArray(value)) {
		return value.map(copyTree);
	}
	if (value === null || typeof value !== "object") {
		return value;
	}
	const prototype = Object.getPrototypeOf(value);
	const isStub = prototype !== Object.prototype && prototype !== null;
	const copy = {};
	for (const [key, entry] of Object.entries(value)) {
		if (!isStub || !key.startsWith("_")) {
			copy[key] = copyTree(entry);
		}
	}
	return copy;
}

/**
 * 深度优先遍历树。回调返回 `false` 时跳过该节点的子树。
 *
 * 与 unist-util-visit 不同，这里只做只读遍历；需要改写树时请配合 {@link copyTree}
 * 或 Sätteri 的 `ctx` 方法。
 */
export function walk(node, visitor) {
	if (!node || typeof node !== "object") {
		return;
	}
	if (visitor(node) === false) {
		return;
	}
	if (Array.isArray(node.children)) {
		for (const child of node.children) {
			walk(child, visitor);
		}
	}
}

/**
 * 提取 mdast 节点的纯文本，行为与已移除的 `mdast-util-to-string` 一致：
 * 优先取 `value`，其次取图片 `alt`，否则拼接子节点。
 */
export function mdastToString(value, options = {}) {
	const includeImageAlt =
		typeof options.includeImageAlt === "boolean"
			? options.includeImageAlt
			: true;
	const includeHtml =
		typeof options.includeHtml === "boolean" ? options.includeHtml : true;

	const one = (node) => {
		if (node && typeof node === "object") {
			if ("value" in node) {
				return node.type === "html" && !includeHtml ? "" : node.value;
			}
			if (includeImageAlt && "alt" in node && node.alt) {
				return node.alt;
			}
			if ("children" in node) {
				return all(node.children);
			}
		}
		if (Array.isArray(node)) {
			return all(node);
		}
		return "";
	};

	const all = (values) => {
		let result = "";
		for (const child of values) {
			result += one(child);
		}
		return result;
	};

	return one(value);
}

/**
 * 从 hast 元素节点的 `properties.className` / `properties.class` 中取出类名列表。
 */
export function classList(node) {
	const value = node?.properties?.className ?? node?.properties?.class;
	if (Array.isArray(value)) {
		return value.map(String);
	}
	if (typeof value === "string") {
		return value.split(/\s+/).filter(Boolean);
	}
	return [];
}

/**
 * 按文档重建树：hook 中执行 `transform(tree)`，有改动时替换根节点。
 */
export function transformTreeInHook(tree, transform) {
	const copy = copyTree(tree);
	const changed = transform(copy);
	return { tree: copy, changed: changed !== false };
}
