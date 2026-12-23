<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import { onMount } from "svelte";
import DropdownItem from "@/components/common/DropdownItem.svelte";
import Icon from "@/components/common/Icon.svelte";
import { DARK_MODE, LIGHT_MODE, SYSTEM_MODE } from "@/constants/constants";
import type { LIGHT_DARK_MODE } from "@/types/config.ts";
import {
	applyThemeToDocument,
	getStoredTheme,
	setTheme,
} from "@/utils/setting-utils";

// Define Swup type for window object
interface SwupHooks {
	on(event: string, callback: () => void): void;
}

interface SwupInstance {
	hooks?: SwupHooks;
}

type WindowWithSwup = Window & { swup?: SwupInstance };

let mode: LIGHT_DARK_MODE = $state(LIGHT_MODE);
let displayedMode: LIGHT_DARK_MODE = $state(LIGHT_MODE); // 显示的实际主题（在system模式下会随系统变化）

function switchScheme(newMode: LIGHT_DARK_MODE) {
	mode = newMode;
	setTheme(newMode);
	updateDisplayedMode();
}

// 更新显示的主题（用于显示当前实际主题）
function updateDisplayedMode() {
	if (mode === SYSTEM_MODE) {
		// 如果是system模式，显示实际的系统主题
		const isSystemDark = window.matchMedia(
			"(prefers-color-scheme: dark)",
		).matches;
		displayedMode = isSystemDark ? DARK_MODE : LIGHT_MODE;
	} else {
		displayedMode = mode;
	}
}

// 使用onMount确保在组件挂载后正确初始化
onMount(() => {
	// 立即获取并设置正确的主题
	const storedTheme = getStoredTheme();
	mode = storedTheme;
	updateDisplayedMode();

	// 确保DOM状态与存储的主题一致（只对非system模式检查）
	if (storedTheme !== SYSTEM_MODE) {
		const currentTheme = document.documentElement.classList.contains("dark")
			? DARK_MODE
			: LIGHT_MODE;
		if (storedTheme !== currentTheme) {
			applyThemeToDocument(storedTheme);
		}
	}

	// 跟随系统主题变化（仅 system 模式需要更新显示状态）
	const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
	const handleSystemChange = () => {
		if (mode === SYSTEM_MODE) {
			updateDisplayedMode();
		}
	};
	mediaQuery.addEventListener("change", handleSystemChange);

	// 添加Swup监听
	const handleContentReplace = () => {
		const newTheme = getStoredTheme();
		mode = newTheme;
		updateDisplayedMode();
	};

	// 检查Swup是否已经加载
	const win = window as WindowWithSwup;
	if (win.swup?.hooks) {
		win.swup.hooks.on("content:replace", handleContentReplace);
	} else {
		document.addEventListener("swup:enable", () => {
			const w = window as WindowWithSwup;
			if (w.swup?.hooks) {
				w.swup.hooks.on("content:replace", handleContentReplace);
			}
		});
	}

	// 监听主题变化事件（含其他标签页的 storage 同步）
	const handleThemeChange = () => {
		mode = getStoredTheme();
		updateDisplayedMode();
	};

	window.addEventListener("theme-change", handleThemeChange);

	// 清理函数
	return () => {
		window.removeEventListener("theme-change", handleThemeChange);
		mediaQuery.removeEventListener("change", handleSystemChange);
	};
});
</script>

<div class="z-50">
	<button
		type="button"
		aria-label="Light/Dark Mode"
		aria-controls="theme-mode-panel"
		aria-expanded="false"
		class="relative btn-plain scale-animation rounded-lg h-11 w-11 active:scale-90"
		id="scheme-switch"
	>
		<div
			class={["absolute inset-0 flex items-center justify-center", { "opacity-0": displayedMode !== LIGHT_MODE }]}
		>
			<Icon icon="tabler:sun" class="text-[1.25rem]"></Icon>
		</div>
		<div
			class={["absolute inset-0 flex items-center justify-center", { "opacity-0": displayedMode !== DARK_MODE }]}
		>
			<Icon icon="tabler:moon" class="text-[1.25rem]"></Icon>
		</div>
	</button>
	<div
		id="theme-mode-panel"
		class="float-panel float-panel-closed absolute transition-all top-21 right-4 p-2 z-50"
		data-floating-panel
		data-floating-panel-trigger="scheme-switch"
		inert
		aria-hidden="true"
	>
		<DropdownItem
			isActive={mode === LIGHT_MODE}
			isLast={false}
			aria-pressed={mode === LIGHT_MODE}
			onclick={() => switchScheme(LIGHT_MODE)}
		>
			<Icon
				icon="tabler:sun"
				class="text-[1.25rem] mr-3"
			></Icon>
			{i18n(I18nKey.lightMode)}
		</DropdownItem>
		<DropdownItem
			isActive={mode === DARK_MODE}
			isLast={false}
			aria-pressed={mode === DARK_MODE}
			onclick={() => switchScheme(DARK_MODE)}
		>
			<Icon
				icon="tabler:moon"
				class="text-[1.25rem] mr-3"
			></Icon>
			{i18n(I18nKey.darkMode)}
		</DropdownItem>
		<DropdownItem
			isActive={mode === SYSTEM_MODE}
			isLast={true}
			aria-pressed={mode === SYSTEM_MODE}
			onclick={() => switchScheme(SYSTEM_MODE)}
		>
			<Icon
				icon="tabler:brightness-auto-filled"
				class="text-[1.25rem] mr-3"
			></Icon>
			{i18n(I18nKey.systemMode)}
		</DropdownItem>
	</div>
</div>
