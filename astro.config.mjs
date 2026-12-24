import { setMaxListeners } from "node:events";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import { satteri } from "@astrojs/markdown-satteri";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import { katex as satteriKatex } from "@nullpinter/satteri-katex";
import { sectionize } from "@nullpinter/satteri-sectionize";
import swup from "@swup/astro";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";
import expressiveCode from "astro-expressive-code";
import icon from "astro-icon";
import { smartLinks } from "astro-smart-links";
import { pluginLanguageLogo } from "ec-lang-logo"; /* Language Logo */
import { pluginCollapsible } from "expressive-code-collapsible"; /* Collapsible */
import { pluginLanguageBadge } from "expressive-code-language-badge"; /* Language Badge */
import "katex/dist/contrib/mhchem.mjs"; // 加载 mhchem 扩展
import { fullEmojiResolver } from "rehype-code-group/emoji"; /* Tab 代码块 */
import {
	satteriCodeGroup,
	satteriCodeGroupLabels,
} from "rehype-code-group/satteri";
import satteriCallouts from "satteri-callouts";
import {
	commentConfig,
	dynamicConfig,
	expressiveCodeConfig,
	fontConfig,
	fontsList,
	galleryConfig,
	mermaidConfig,
	plantumlConfig,
	siteConfig,
} from "./src/config";
import I18nKey from "./src/i18n/i18nKey";
import { i18n } from "./src/i18n/translation";
import { hastAutolinkHeadings } from "./src/plugins/hast-autolink-headings.mjs";
import { hastDiagramPanZoom } from "./src/plugins/hast-diagram-panzoom.mjs";
import hastEmailProtection from "./src/plugins/hast-email-protection.mjs";
import hastExternalLinks from "./src/plugins/hast-external-links.mjs";
import hastFigure from "./src/plugins/hast-figure.mjs";
import { hastGithubCard } from "./src/plugins/hast-github-card.mjs";
import hastImageReferrerPolicy from "./src/plugins/hast-image-referrer-policy.mjs";
import { hastMermaid } from "./src/plugins/hast-mermaid.mjs";
import hastNormalizeSiteLinks from "./src/plugins/hast-normalize-site-links.mjs";
import { hastPlantuml } from "./src/plugins/hast-plantuml.mjs";
import { hastSlug } from "./src/plugins/hast-slug.mjs";
import { mdastAdmonitionCallout } from "./src/plugins/mdast-admonition-callout.js";
import { mdastDirectives } from "./src/plugins/mdast-directives.js";
import { mdastExcerpt } from "./src/plugins/mdast-excerpt.js";
import { mdastImageGrid } from "./src/plugins/mdast-image-grid.js";
import { mdastMermaid } from "./src/plugins/mdast-mermaid.js";
import { mdastPackageManagers } from "./src/plugins/mdast-package-managers.js";
import { mdastPlantuml } from "./src/plugins/mdast-plantuml.js";
import { mdastReadingTime } from "./src/plugins/mdast-reading-time.mjs";
import { mdastWikiLink } from "./src/plugins/mdast-wiki-link.js";
import { collectUsedFontCssVars } from "./src/utils/fontHelper";

if (process.env.NODE_ENV === "development") {
	setMaxListeners(20);
}

const adapter = process.env.CF_WORKERS
	? cloudflare({
			prerenderEnvironment: "node",
		})
	: undefined;

// 站点部署子路径；同时供 sitemap filter 剥前缀使用，改部署路径只需改这一处
const BASE = "/";

// sitemap filter 收到的是含 base 的绝对 URL：先剥掉前缀，否则子路径部署下
// 下面的页面开关分支永不命中（与 url-utils.getCanonicalUrl 同一处理）。
function stripBase(pathname) {
	const prefix = BASE.replace(/\/+$/, "");
	return prefix && pathname.startsWith(`${prefix}/`)
		? pathname.slice(prefix.length)
		: pathname;
}

// 密码保护页（加密文章与加密相册）不进 sitemap：配置期拿不到 frontmatter.password，
// 但 EncryptedContent.astro 会渲染同时带 data-encrypted 与 data-slug 的容器，构建完成
// 后据此从 sitemap-*.xml 移除对应条目，与页面自设的 noindex 保持一致。
// 正文里出现的同名文本会被转义成实体，伪造不出标签，故只匹配标签内的属性。
const ENCRYPTED_TAG =
	/<[a-z][^>]*\bdata-encrypted=[^>]*\bdata-slug=[^>]*>|<[a-z][^>]*\bdata-slug=[^>]*\bdata-encrypted=[^>]*>/i;

// loc 与产物目录统一成「已解码、无首尾斜杠」再比，否则中文 slug 与非根 site_url 漏匹配
function toRelativePath(pathname) {
	return decodeURIComponent(pathname).replace(/^\/+|\/+$/g, "");
}

function hideEncryptedFromSitemap() {
	return {
		name: "hide-encrypted-from-sitemap",
		hooks: {
			"astro:build:done": async ({ dir }) => {
				const outDir = fileURLToPath(dir);
				// 空相册走空状态分支、不渲染加密容器，故按 galleryConfig 补齐（页面路径同源）
				const protectedPaths = new Set(
					galleryConfig.albums
						.filter((album) => album.password)
						.map((album) => toRelativePath(`/gallery/${album.id}`)),
				);
				const walk = (current) => {
					for (const entry of readdirSync(current, { withFileTypes: true })) {
						const child = join(current, entry.name);
						if (entry.isDirectory()) {
							walk(child);
						} else if (entry.name.endsWith(".html")) {
							if (!ENCRYPTED_TAG.test(readFileSync(child, "utf-8"))) continue;
							const dirs = relative(outDir, child).split(sep).slice(0, -1);
							const page =
								entry.name === "index.html"
									? dirs.join("/")
									: [...dirs, entry.name.replace(/\.html$/, "")].join("/");
							if (page) protectedPaths.add(toRelativePath(page));
						}
					}
				};
				walk(outDir);
				if (protectedPaths.size === 0) return;
				// site_url 自带的子路径与部署 BASE 都不属于受保护页路径，比对前先剥掉
				const prefixes = [
					toRelativePath(new URL(siteConfig.site_url).pathname),
					toRelativePath(BASE),
				].filter(Boolean);
				for (const file of readdirSync(outDir)) {
					if (!/^sitemap-.*\.xml$/.test(file)) continue;
					const xmlPath = join(outDir, file);
					const xml = readFileSync(xmlPath, "utf-8");
					const next = xml.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
						const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
						if (!loc) return block;
						let path = toRelativePath(new URL(loc).pathname);
						for (const prefix of prefixes) {
							if (path.startsWith(`${prefix}/`))
								path = path.slice(prefix.length + 1);
						}
						// 精确匹配：后缀匹配会连删 slug 相同的公开页
						return protectedPaths.has(path) ? "" : block;
					});
					if (next !== xml) writeFileSync(xmlPath, next);
				}
			},
		},
	};
}

// https://astro.build/config
export default defineConfig({
	site: siteConfig.site_url,

	base: BASE,
	trailingSlash: "always",

	// 字体配置 - 只加载实际使用的字体，跳过未引用的以加快构建
	fonts: (() => {
		// 禁用字体功能时直接返回空数组，跳过 Astro Font API 集成
		if (!fontConfig.enable) return [];

		const used = collectUsedFontCssVars(fontConfig);
		return fontsList
			.filter((f) => used.has(f.cssVariable))
			.map((f) => {
				let provider;
				switch (f.provider) {
					case "google":
						provider = fontProviders.google();
						break;
					case "fontsource":
						provider = fontProviders.fontsource();
						break;
					case "local":
						provider = fontProviders.local();
						break;
					case "bunny":
						provider = fontProviders.bunny();
						break;
					case "fontshare":
						provider = fontProviders.fontshare();
						break;
					case "npm":
						provider = fontProviders.npm();
						break;
					default:
						provider = f.provider;
				}
				return { ...f, provider };
			});
	})(),

	adapter,

	// 图像优化配置
	image: {
		// 组件可自行传入 layout/widths；这里只控制 Markdown 正文图片
		layout: "none",
	},

	integrations: [
		smartLinks({
			internalLinkClass: "internal-link",
			externalLinkClass: "external-link",
			brokenLinkClass: "broken-link",
			// 外链图标由 markdown.css 的 ::after 绘制，不向 DOM 注入文本节点，
			// 以免 GitHub 卡片、Wiki 卡片等自定义链接混入多余的“↗”
			content: null,
			target: "_blank",
			rel: "noopener noreferrer",
			// 将构建输出中的所有文件（.asc、.pbs 等公开资源）视为合法路由，
			// 避免静态资源链接被误判为断链
			includeAllFiles: true,
			// sitemap 由 @astrojs/sitemap 在本集成之后生成，检查时文件尚未落盘，
			// 页脚里的 sitemap 链接不应被标成断链
			ignore: [/^\/sitemap-index\.xml$/],
		}),
		swup({
			theme: false,
			animationClass: "transition-swup-", // see https://swup.js.org/options/#animationselector
			// the default value `transition-` cause transition delay
			// when the Tailwind class `transition-all` is used
			containers: [
				"#banner-overlay-container",
				"#banner-dim-container",
				"#swup-container",
				"#left-sidebar-dynamic",
				"#right-sidebar-dynamic",
				"#floating-toc-wrapper",
			],
			smoothScrolling: false,
			cache: true,
			preload: {
				hover: true,
				visible: true,
			},
			accessibility: true,
			updateHead: true,
			updateBodyClass: false,
			globalInstance: true,
			// 排除非 HTML 资源链接（如 PGP 公钥 .asc、PDF、压缩包等），
			// 避免 Swup 将其当作页面导航并替换容器内容导致样式丢失。
			// 使用 RegExp 数组，Swup 序列化时无需通过 new Function 还原（兼容 CSP）。
			ignore: [
				/\.(?:asc|gpg|pub|key|pbs|pdf|zip|tar|gz|tgz|7z|rar)(?:[?#].*)?$/i,
			],
			// 滚动相关配置优化
			resolveUrl: (url) => url,
			animateHistoryBrowsing: false,
			skipPopStateHandling: (event) => {
				// 跳过锚点链接的处理，让浏览器原生处理
				return event.state?.url?.includes("#");
			},
		}),
		icon({
			include: {
				tabler: ["*"],
				"material-symbols": ["*"],
				"fa7-brands": ["*"],
				"fa7-regular": ["*"],
				"fa7-solid": ["*"],
				"simple-icons": ["*"],
				mdi: ["*"],
				mingcute: ["*"],
			},
		}),
		expressiveCode({
			themes: [expressiveCodeConfig.darkTheme, expressiveCodeConfig.lightTheme],
			useDarkModeMediaQuery: false,
			themeCssSelector: (theme) => `[data-theme='${theme.name}']`,
			plugins: [
				// pluginLanguageBadge 配置 - 从expressiveCodeConfig读取设置
				...(expressiveCodeConfig.pluginLanguageBadge?.enable === true
					? [pluginLanguageBadge()]
					: []),
				// pluginLanguageLogo 配置 - 从expressiveCodeConfig读取设置
				...(expressiveCodeConfig.pluginLanguageLogo?.enable === true
					? [
							pluginLanguageLogo({
								color: expressiveCodeConfig.pluginLanguageLogo.color ?? "mono",
								excludedLangs:
									expressiveCodeConfig.pluginLanguageLogo.excludedLangs ?? [],
							}),
						]
					: []),
				pluginCollapsibleSections(),
				pluginLineNumbers(),
				// pluginCollapsible 配置 - 从expressiveCodeConfig读取设置，使用i18n文本
				...(expressiveCodeConfig.pluginCollapsible?.enable === true
					? [
							pluginCollapsible({
								lineThreshold:
									expressiveCodeConfig.pluginCollapsible.lineThreshold || 15,
								previewLines:
									expressiveCodeConfig.pluginCollapsible.previewLines || 8,
								defaultCollapsed:
									expressiveCodeConfig.pluginCollapsible.defaultCollapsed ??
									true,
								expandButtonText: i18n(I18nKey.codeCollapsibleShowMore),
								collapseButtonText: i18n(I18nKey.codeCollapsibleShowLess),
								expandedAnnouncement: i18n(I18nKey.codeCollapsibleExpanded),
								collapsedAnnouncement: i18n(I18nKey.codeCollapsibleCollapsed),
							}),
						]
					: []),
			],
			defaultProps: {
				wrap: false,
				overridesByLang: {
					shellsession: {
						showLineNumbers: false,
					},
				},
			},
			styleOverrides: {
				borderRadius: "0.75rem",
				codeFontSize: "0.875rem",
				codeFontFamily:
					"var(--font-code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace)",
				codeLineHeight: "1.5rem",
				frames: {},
				textMarkers: {
					delHue: 0,
					insHue: 180,
					markHue: 250,
				},
				languageBadge: {
					fontSize: "0.75rem",
					fontWeight: "bold",
					borderRadius: "0.25rem",
					opacity: "1",
					borderWidth: "0px",
					borderColor: "transparent",
				},
			},
			frames: {
				// 保留原生复制按钮，外观由 src/styles/expressive-code.css 覆盖成主题风格
				showCopyToClipboardButton: true,
			},
		}),
		svelte(),
		sitemap({
			filter: (page) => {
				// 根据页面开关配置过滤sitemap
				const url = new URL(page);
				const pathname = stripBase(url.pathname);
				if (pathname === "/dynamic/" && !siteConfig.pages.dynamic) {
					return false;
				}
				if (pathname.startsWith("/gallery/") && !siteConfig.pages.gallery) {
					return false;
				}
				if (pathname === "/friends/" && !siteConfig.pages.friends) {
					return false;
				}
				if (pathname === "/guestbook/" && !siteConfig.pages.guestbook) {
					return false;
				}
				if (pathname === "/booknav/" && !siteConfig.pages.booknav) {
					return false;
				}
				if (pathname === "/bilibili/" && !siteConfig.pages.bilibili) {
					return false;
				}
				if (pathname === "/bangumi/" && !siteConfig.pages.bangumi) {
					return false;
				}
				if (pathname === "/vndb/" && !siteConfig.pages.vndb) {
					return false;
				}
				if (pathname === "/myanimelist/" && !siteConfig.pages.mal) {
					return false;
				}
				// 动态页评论嵌入页：评论关闭时重定向到 /404/，不应进 sitemap
				if (
					pathname === "/dynamic/comments/" &&
					(dynamicConfig.showComment === false ||
						!commentConfig.type ||
						commentConfig.type === "none")
				) {
					return false;
				}
				if (pathname === "/sponsor/" && !siteConfig.pages.sponsor) {
					return false;
				}
				return true;
			},
		}),
		hideEncryptedFromSitemap(),
		mdx(),
	],
	markdown: {
		// 代码高亮由 astro-expressive-code 接管，关闭 Astro 默认的 Shiki
		syntaxHighlight: false,
		// Astro 7 默认的 Sätteri 处理器；mdast 插件对应原 remark 阶段，hast 插件对应原 rehype 阶段
		processor: satteri({
			features: {
				math: true,
				directive: true,
			},
			mdastPlugins: [
				mdastPackageManagers(),
				satteriCodeGroupLabels(),
				...(siteConfig.post.callouts.enablePythonMarkdownAdmonitions !== false
					? [mdastAdmonitionCallout()]
					: []),
				mdastMermaid(),
				mdastPlantuml(plantumlConfig),
				mdastReadingTime(),
				mdastWikiLink(),
				mdastImageGrid(),
				mdastExcerpt(),
				// KaTeX 必须在 reading-time / excerpt 之后运行，避免渲染后的公式文本被计入字数
				satteriKatex({ strict: "ignore" }),
				mdastDirectives(),
				sectionize(),
			],
			hastPlugins: [
				satteriCallouts({ theme: siteConfig.post.callouts.theme }),
				hastSlug(),
				satteriCodeGroup({ assets: "none", labelResolver: fullEmojiResolver }),
				hastMermaid(mermaidConfig),
				hastPlantuml(),
				hastDiagramPanZoom(),
				hastFigure(),
				hastImageReferrerPolicy({
					domains: siteConfig.imageOptimization?.noReferrerDomains || [],
				}),
				hastNormalizeSiteLinks({ siteUrl: siteConfig.site_url }),
				hastExternalLinks({ siteUrl: siteConfig.site_url }),
				hastEmailProtection({ method: "base64" }), // 邮箱保护插件，支持 'base64' 或 'rot13'
				hastGithubCard(),
				hastAutolinkHeadings(),
			],
		}),
	},
	vite: {
		plugins: [tailwindcss()],
		server: {
			watch: {
				ignored: ["**/package/**", "**/Firefly-docs/**"],
			},
		},
		resolve: {
			alias: {
				"@satteri-callouts-theme": `satteri-callouts/theme/${siteConfig.post.callouts.theme}`,
			},
		},
		build: {
			// 使用 Oxc 压缩器；console.log / console.debug 无副作用，未使用返回值时会被 dead code elimination 移除，
			// console.warn / console.error 保留，确保生产环境出错时仍有日志可查
			minify: "oxc",
			rolldownOptions: {
				treeshake: {
					manualPureFunctions: ["console.log", "console.debug"],
				},
				output: {
					minify: {
						// 删除 debugger 语句
						compress: { dropDebugger: true },
						mangle: true,
					},
				},
				onwarn(warning, warn) {
					// temporarily suppress this warning
					if (
						warning.message.includes("is dynamically imported by") &&
						warning.message.includes("but also statically imported by")
					) {
						return;
					}
					warn(warning);
				},
			},
			// CSS 优化（Vite 8 默认使用 lightningcss 压缩 CSS）
			cssCodeSplit: true,
			cssMinify: "lightningcss",
			assetsInlineLimit: 4096,
		},
	},
	compressHTML: true,
	experimental: {
		parallelPrerender: true,
	},
});
