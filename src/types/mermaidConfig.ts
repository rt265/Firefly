/**
 * merman Theme v2 中提供亮色外观的内置主题预设名
 */
export type MermaidLightThemeName =
	| "studio"
	| "prism"
	| "paper"
	| "monograph"
	| "swiss"
	| "high-contrast"
	| "gruvbox"
	| "tokyo"
	| "paper-cut"
	| "riso"
	| "carbon-copy"
	| "pop-art"
	| "aurora"
	| "sketch"
	| "bauhaus"
	| "ukiyo"
	| "botanical";

/**
 * merman Theme v2 中提供暗色外观的内置主题预设名
 */
export type MermaidDarkThemeName =
	| "studio"
	| "prism"
	| "paper"
	| "monograph"
	| "swiss"
	| "high-contrast"
	| "gruvbox"
	| "tokyo"
	| "blueprint"
	| "lacquer"
	| "cyberpunk"
	| "aurora"
	| "sketch"
	| "phosphor";

/**
 * Mermaid 图表渲染配置
 *
 * 控制 markdown 文章中 ` ```mermaid ` 代码块在构建时的服务端 SVG 渲染行为。
 */
export type MermaidConfig = {
	/** 亮色模式下使用的 merman 主题预设名 */
	lightTheme: MermaidLightThemeName;
	/** 暗色模式下使用的 merman 主题预设名 */
	darkTheme: MermaidDarkThemeName;
};
