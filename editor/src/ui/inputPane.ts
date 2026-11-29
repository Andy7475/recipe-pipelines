// The input pane: CSV text, typed or pasted, or a file opened or dropped here.

import { h } from "./dom";
import { exampleInput, setInput, state, subscribe } from "./state";

const note = h("span", { class: "note" });
const text = h("textarea", {
  class: "input-text",
  spellcheck: "false",
  onInput: () => {
    const bytes = new TextEncoder().encode(text.value);
    setInput(bytes, `${bytes.length} bytes`, true);
    note.textContent = state.inputLabel;
  },
});

async function openFile(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  setInput(bytes, `${file.name}, ${bytes.length} bytes`);
}

function show(): void {
  text.value = new TextDecoder().decode(state.input);
  note.textContent = state.inputLabel || `${state.input.length} bytes`;
}

export const inputPane = h(
  "section",
  { class: "pane input" },
  h(
    "div",
    { class: "pane-head" },
    h("h2", {}, "Input"),
    note,
    h(
      "label",
      { class: "button" },
      "Open CSV…",
      h("input", {
        type: "file",
        accept: ".csv,text/csv,text/plain",
        hidden: true,
        onChange: (e: Event) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file) void openFile(file);
        },
      }),
    ),
  ),
  text,
);

inputPane.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
});
inputPane.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  e.preventDefault();
  void openFile(file);
});

subscribe("input", show);
text.value = exampleInput;
show();
