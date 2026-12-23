import { getImage } from "astro:assets";
import { getImageFormats } from "@/utils/image-utils";
import { loadLocalImage } from "@/utils/schema-image";
import { url } from "@/utils/url-utils";

export interface WallpaperPreloadLink {
	href: string;
	media: string;
	imagesrcset?: string;
	imagesizes?: string;
}

interface WallpaperPreloadSource {
	src: string;
	media: string;
	width: number;
	widths: number[];
	sizes: string;
	quality: number;
}

async function resolvePreloadLink(
	source: WallpaperPreloadSource,
): Promise<WallpaperPreloadLink | null> {
	const { src } = source;
	if (!src || src.startsWith("data:")) return null;
	if (/^(?:https?:)?\/\//i.test(src)) {
		return { href: src, media: source.media };
	}
	if (src.startsWith("/")) {
		return { href: url(src), media: source.media };
	}

	const formats = getImageFormats();
	if (formats.length !== 1) return null;
	const image = await loadLocalImage(src, "");
	if (!image) return null;
	const optimized = await getImage({
		src: image,
		width: source.width,
		widths: source.widths,
		sizes: source.sizes,
		layout: "constrained",
		format: formats[0],
		quality: source.quality,
	});
	return {
		href: optimized.src,
		media: source.media,
		imagesrcset: optimized.srcSet.attribute || undefined,
		imagesizes: source.sizes,
	};
}

export async function getWallpaperPreloads(options: {
	mobile: string[];
	desktop: string[];
	mobileQuality: number;
	desktopQuality: number;
}): Promise<WallpaperPreloadLink[]> {
	const sources: WallpaperPreloadSource[] = [];
	if (options.mobile[0]) {
		sources.push({
			src: options.mobile[0],
			media: "(max-width: 1023px)",
			width: 828,
			widths: [640, 828],
			sizes: "100vw",
			quality: options.mobileQuality,
		});
	}
	if (options.desktop[0]) {
		sources.push({
			src: options.desktop[0],
			media: "(min-width: 1024px)",
			width: 1920,
			widths: [1280, 1920],
			sizes: "100vw",
			quality: options.desktopQuality,
		});
	}
	const resolved = await Promise.all(sources.map(resolvePreloadLink));
	return resolved.filter((link): link is WallpaperPreloadLink => link !== null);
}
