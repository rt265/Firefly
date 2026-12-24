import { markdownToMdast } from "satteri";

/**
 * Sätteri mdast 插件：把 Python-Markdown / MkDocs Material 风格的 admonition
 * （`!!! note "Title"`、`??? warning`）转换为 GitHub 风格的 blockquote callout
 * （`> [!note] Title`），后续由 satteri-callouts 渲染。
 *
 * 移植自 remark-admonition-to-blockquote-callout（MIT，lin-stephanie）：
 * 原插件通过 VFile 读取原始 Markdown 并重新解析；这里改用 Sätteri 提供的
 * `ctx.source`（原始源码）与 `markdownToMdast` 重新解析。
 */

const lineEndingRegex = /\r\n?|\n/g;
const openingMarkerRegex =
	/^(?<indent>[ \t]*)(?<marker>!{3}|\?{3})(?<open>\+?) ?(?<classes>[\w-]+(?: +[\w-]+)*)(?: +"(?<title>.*?)")? *$/;
const fenceRegex = /^[ \t]{0,3}(?<marker>`{3,}|~{3,})/;

function isPositionedNode(value) {
	return typeof value === "object" && value !== null;
}

function isListItemPositionedNode(value) {
	return (
		value.type === "listItem" &&
		typeof value.position?.start?.line === "number" &&
		typeof value.position?.end?.line === "number"
	);
}

function splitLines(value) {
	const lines = [];
	let start = 0;
	let line = 1;
	for (const match of value.matchAll(lineEndingRegex)) {
		const { index } = match;
		lines.push({
			value: value.slice(start, index),
			ending: match[0],
			line,
		});
		start = index + match[0].length;
		line += 1;
	}
	if (start < value.length) {
		lines.push({ value: value.slice(start), ending: "", line });
	}
	return lines;
}

function leadingWhitespace(value) {
	return /^[ \t]*/.exec(value)?.[0] ?? "";
}

function indentationSize(value) {
	let size = 0;
	for (const character of value) {
		size += character === "\t" ? 4 : 1;
	}
	return size;
}

function isBlank(value) {
	return /^[ \t]*$/.test(value);
}

function stripContainerIndent(value, indent) {
	return indent.length > 0 && value.startsWith(indent)
		? value.slice(indent.length)
		: value;
}

function sharedWhitespacePrefix(left, right) {
	let index = 0;
	while (
		index < left.length &&
		index < right.length &&
		left[index] === right[index]
	) {
		index += 1;
	}
	return left.slice(0, index);
}

function getBodyIndent(lines) {
	let indent;
	for (const line of lines) {
		if (isBlank(line.value)) continue;
		const whitespace = leadingWhitespace(line.value);
		indent =
			indent === undefined
				? whitespace
				: sharedWhitespacePrefix(indent, whitespace);
		if (indent.length === 0) break;
	}
	return indent ?? "";
}

function stripBodyIndent(value, indent) {
	return indent.length > 0 && value.startsWith(indent)
		? value.slice(indent.length)
		: value;
}

function parseOpening(value) {
	const match = openingMarkerRegex.exec(value);
	if (!match?.groups) return undefined;
	const [type] = match.groups.classes.toLowerCase().split(" ");
	const { title } = match.groups;
	return {
		indent: match.groups.indent,
		marker: match.groups.marker,
		open: match.groups.open,
		type,
		title: title === undefined || title === "" ? undefined : title,
	};
}

function getCalloutOpening(opening) {
	const collapsible =
		opening.marker === "!!!" ? "" : opening.open === "+" ? "+" : "-";
	const title = opening.title === undefined ? "" : ` ${opening.title}`;
	return `> [!${opening.type}]${collapsible}${title}`;
}

function toBlockquoteLine(value) {
	return value.length > 0 ? `> ${value}` : ">";
}

function isListItemLine(line, listItemLines) {
	return listItemLines.has(line);
}

function getOutputIndent(line, opening, listItemLines) {
	return isListItemLine(line.line, listItemLines) ? opening.indent : "";
}

function findAdmonitionEnd(lines, start, opening) {
	const openingIndentSize = indentationSize(opening.indent);
	let end = start + 1;
	for (; end < lines.length; end += 1) {
		const { value } = lines[end];
		if (isBlank(value)) continue;
		const indent = leadingWhitespace(value);
		const indentSize = indentationSize(indent);
		if (indentSize <= openingIndentSize) break;
	}
	return end;
}

function transformAdmonition(lines, start, opening, listItemLines) {
	const end = findAdmonitionEnd(lines, start, opening);
	let bodyEnd = end;
	while (bodyEnd > start + 1 && isBlank(lines[bodyEnd - 1].value)) {
		bodyEnd -= 1;
	}
	const body = lines.slice(start + 1, bodyEnd).map((line) => ({
		value: stripContainerIndent(line.value, opening.indent),
		ending: line.ending,
		line: line.line,
	}));
	const bodyIndent = getBodyIndent(body);
	const normalizedBody = body.map((line) => ({
		value: stripBodyIndent(line.value, bodyIndent),
		ending: line.ending,
		line: line.line,
	}));
	const transformedBody = transformLines(normalizedBody, listItemLines);
	const outputIndent = getOutputIndent(lines[start], opening, listItemLines);
	const output = [
		{
			...lines[start],
			value: `${outputIndent}${getCalloutOpening(opening)}`,
		},
		...transformedBody.map((line) => {
			const { separator } = line;
			if (separator) {
				separator.depth += 1;
				separator.prefix = `${outputIndent}${toBlockquoteLine(separator.prefix)}`;
			}
			return {
				...line,
				value: `${outputIndent}${toBlockquoteLine(line.value)}`,
			};
		}),
	];
	if (bodyEnd === end && end < lines.length) {
		const lastLine = output.length - 1;
		output[lastLine].separator = {
			openingLine: lines[start].line,
			depth: 1,
			prefix: "",
		};
	}
	lines.splice(start, bodyEnd - start, ...output);
	return start + output.length;
}

function linesToMarkdown(lines) {
	return lines
		.map(({ value, ending, separator }) =>
			separator?.needed
				? value + ending + separator.prefix + ending
				: value + ending,
		)
		.join("");
}

function transformLines(lines, listItemLines) {
	let fence;
	for (let index = 0; index < lines.length; ) {
		const fenceMatch = fenceRegex.exec(lines[index].value);
		if (fence) {
			if (fenceMatch?.groups?.marker.startsWith(fence)) {
				fence = undefined;
			}
			index += 1;
			continue;
		}
		if (fenceMatch?.groups) {
			fence = fenceMatch.groups.marker[0];
			index += 1;
			continue;
		}
		const opening = parseOpening(lines[index].value);
		if (!opening) {
			index += 1;
			continue;
		}
		index = transformAdmonition(lines, index, opening, listItemLines);
	}
	return lines;
}

function collectListItemLines(node, lines = new Set()) {
	if (!isPositionedNode(node)) return lines;
	if (isListItemPositionedNode(node)) {
		const {
			position: {
				start: { line: startLine },
				end: { line: endLine },
			},
		} = node;
		for (let line = startLine; line <= endLine; line += 1) {
			lines.add(line);
		}
	}
	if (Array.isArray(node.children)) {
		for (const child of node.children) collectListItemLines(child, lines);
	}
	return lines;
}

function addMissingSeparators(lines, tree) {
	const outputLineNumbers = new Map();
	const pending = new Map();
	let outputLine = 0;
	for (const [index, line] of lines.entries()) {
		outputLine += 1;
		outputLineNumbers.set(line.line, outputLine);
		const { separator } = line;
		if (!separator) continue;
		if (separator.needed) {
			outputLine += 1;
			continue;
		}
		const openingLine = outputLineNumbers.get(separator.openingLine);
		if (openingLine === undefined) continue;
		const next = lines[index + 1].value.slice(separator.prefix.length);
		pending.set(outputLine, {
			separator,
			openingLine,
			nextIsQuote: next[leadingWhitespace(next).length] === ">",
		});
	}
	if (pending.size === 0) return false;
	const joinedQuotes = new Set();
	const continuations = new Set();

	function visitNode(node, parentDepth) {
		const depth = node.type === "blockquote" ? parentDepth + 1 : parentDepth;
		if (node.type === "blockquote" && node.position) {
			const { start, end } = node.position;
			const { line: firstLine } = start;
			for (let line = firstLine; line < end.line; line += 1) {
				const candidate = pending.get(line);
				if (
					candidate?.separator.depth !== depth ||
					candidate.openingLine < firstLine
				) {
					continue;
				}
				const { separator, nextIsQuote } = candidate;
				const needed = nextIsQuote ? joinedQuotes : continuations;
				needed.add(separator);
			}
		}
		if ("children" in node) {
			for (const child of node.children) visitNode(child, depth);
		}
	}

	visitNode(tree, 0);
	// Split joined quotes first. Their contents determine whether a later line
	// can lazily continue a paragraph.
	const needed = joinedQuotes.size > 0 ? joinedQuotes : continuations;
	for (const separator of needed) separator.needed = true;
	return needed.size > 0;
}

function isRoot(value) {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		value.type === "root"
	);
}

export function mdastAdmonitionCallout() {
	return (factoryCtx) => ({
		name: "mdast-admonition-callout",
		options: { position: true },
		after(root, ctx) {
			const markdown = ctx.source;
			if (!markdown) return;
			const lines = transformLines(
				splitLines(markdown),
				collectListItemLines(root),
			);
			const nextMarkdown = linesToMarkdown(lines);
			if (nextMarkdown === markdown) return;

			let nextTree = markdownToMdast(nextMarkdown, {
				features: factoryCtx.features,
			});
			while (isRoot(nextTree) && addMissingSeparators(lines, nextTree)) {
				nextTree = markdownToMdast(linesToMarkdown(lines), {
					features: factoryCtx.features,
				});
			}
			if (isRoot(nextTree)) {
				ctx.replaceNode(root, nextTree);
			}
		},
	});
}
