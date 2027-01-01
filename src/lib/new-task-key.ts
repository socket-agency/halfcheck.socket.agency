type KeyPress = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "repeat">;

const LATIN_KEY = /^[\u0000-\u024f]/;
const TYPING_TARGETS = "input, textarea, [contenteditable], [role=combobox]";
const OPEN_LAYERS = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]";

export function isNewTaskKey({ key, code, metaKey, ctrlKey, altKey, repeat }: KeyPress): boolean {
  if (metaKey || ctrlKey || altKey || repeat) return false;
  return key.toLowerCase() === "n" || (code === "KeyN" && !LATIN_KEY.test(key));
}

export function isBusyElsewhere(target: EventTarget | null): boolean {
  const typing = target instanceof Element && target.closest(TYPING_TARGETS) !== null;
  return typing || document.querySelector(OPEN_LAYERS) !== null;
}
