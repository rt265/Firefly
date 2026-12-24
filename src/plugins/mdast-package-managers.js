import { copyTree } from "./utils/satteri-helpers.js";

/**
 * Sätteri mdast 插件：把带 `npm2yarn` meta 的代码块展开为
 * `::: code-group` 包裹的各包管理器命令。移植自 rehype-code-group/package-managers。
 */

/** @typedef {"bun" | "npm" | "pnpm" | "yarn"} PackageManager */

/**
 * @typedef {Object} PackageManagerOptions
 * @property {"error" | "silent" | "warn"} [diagnostics="warn"]
 * @property {PackageManager[]} [packageManagers]
 */

const translateCommand = (command, manager) => {
	if (command.includes("\n")) {
		return command
			.split("\n")
			.map((line) => translateCommand(line, manager))
			.join("\n");
	}
	if (manager === "npm") return command;
	if (command.trim() === "npm ci") {
		return manager === "yarn"
			? "yarn install --immutable"
			: `${manager} install --frozen-lockfile`;
	}
	const install = command.trim().match(/^npm\s+(?:install|i)\s+(.+)$/);
	if (install) return `${manager} add ${install[1]}`;
	const remove = command.trim().match(/^npm\s+(?:uninstall|remove|rm)\s+(.+)$/);
	if (remove) return `${manager} remove ${remove[1]}`;
	const run = command.trim().match(/^npm\s+run\s+(.+)$/);
	if (run) return `${manager} run ${run[1]}`;
	const executable = command.trim().match(/^npx\s+(.+)$/);
	if (executable) {
		return manager === "bun"
			? `bunx ${executable[1]}`
			: `${manager} dlx ${executable[1]}`;
	}
	return command;
};

const paragraph = (value) => ({
	type: "paragraph",
	children: [{ type: "text", value }],
});

const transformParent = (parent, managers, onUnsupported) => {
	if (!Array.isArray(parent.children)) return false;
	let changed = false;
	for (let index = 0; index < parent.children.length; index += 1) {
		const child = parent.children[index];
		if (child.type !== "code" || child.meta?.trim() !== "npm2yarn") {
			if (transformParent(child, managers, onUnsupported)) {
				changed = true;
			}
			continue;
		}
		const code = child;
		for (const line of code.value.split("\n")) {
			const command = line.trim();
			if (
				/^(?:npm|npx)\s/.test(command) &&
				translateCommand(command, "pnpm") === command
			) {
				onUnsupported(command, code);
			}
		}
		parent.children.splice(
			index,
			1,
			paragraph("::: code-group"),
			...managers.map((manager) => ({
				type: "code",
				lang: code.lang,
				meta: `[${manager}]`,
				value: translateCommand(code.value, manager),
			})),
			paragraph(":::"),
		);
		index += managers.length + 1;
		changed = true;
	}
	return changed;
};

/**
 * @param {PackageManagerOptions} [options]
 */
export function mdastPackageManagers(options = {}) {
	const managers = options.packageManagers ?? ["npm", "pnpm", "yarn", "bun"];
	const diagnostics = options.diagnostics ?? "warn";
	return {
		name: "mdast-package-managers",
		after(root, ctx) {
			const tree = copyTree(root);
			const changed = transformParent(tree, managers, (command) => {
				if (diagnostics === "silent") {
					return;
				}
				const reason = `Unable to translate npm command: "${command}".`;
				if (diagnostics === "error") {
					throw new Error(`mdast-package-managers: ${reason}`);
				}
				ctx.report({
					message: `mdast-package-managers: ${reason}`,
					severity: "warning",
				});
			});
			if (changed) {
				ctx.replaceNode(root, tree);
			}
		},
	};
}
