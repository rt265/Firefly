/**
 * Safari 等不支持 `closedby` 的浏览器中，为 `dialog[closedby="any"]` 补上点击背景关闭。
 * 返回清理函数，应在对话框销毁时调用。
 */
export function enableClosedByAnyFallback(
	dialog: HTMLDialogElement,
): () => void {
	if ("closedBy" in HTMLDialogElement.prototype) {
		return () => {};
	}
	const outside = (event: PointerEvent): boolean => {
		const rect = dialog.getBoundingClientRect();
		return (
			event.clientX < rect.left ||
			event.clientX > rect.right ||
			event.clientY < rect.top ||
			event.clientY > rect.bottom
		);
	};
	let pressedOutside = false;
	const onPointerDown = (event: PointerEvent): void => {
		pressedOutside = outside(event);
	};
	const onPointerUp = (event: PointerEvent): void => {
		if (pressedOutside && outside(event)) dialog.close();
	};
	dialog.addEventListener("pointerdown", onPointerDown);
	dialog.addEventListener("pointerup", onPointerUp);
	return () => {
		dialog.removeEventListener("pointerdown", onPointerDown);
		dialog.removeEventListener("pointerup", onPointerUp);
	};
}
