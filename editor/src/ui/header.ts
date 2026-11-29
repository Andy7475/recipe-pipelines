// The header: the recipe's name, and opening, saving and loading the example recipe.

import exampleRecipe from "../../../conformance/recipes/whitepaper-example/recipe.yaml?raw";
import { writeRecipeFile } from "../editor/recipeFile";
import { catalogueReference } from "../runtime/catalogue";
import { RecipeError } from "../runtime/errors";
import { parseRecipe } from "../runtime/recipe";
import { h } from "./dom";
import { exampleInput, replaceRecipe, setInput, setRecipeName, state, subscribe } from "./state";

const message = h("span", { class: "recipe-message" });
const nameInput = h("input", {
  type: "text",
  spellcheck: "false",
  onInput: () => setRecipeName(nameInput.value),
});

function say(text: string, isError = false): void {
  message.textContent = text;
  message.className = isError ? "recipe-message error" : "recipe-message";
}

async function openRecipeFile(file: File): Promise<void> {
  try {
    replaceRecipe(parseRecipe(await file.text()));
  } catch (error) {
    if (!(error instanceof RecipeError)) throw error;
    say(`${file.name} cannot be opened: ${error.message}`, true);
    return;
  }
  say(`Opened ${file.name}`);
}

function saveRecipeFile(): void {
  const blob = new Blob([writeRecipeFile(state.recipe)], { type: "text/yaml" });
  const link = h("a", { href: URL.createObjectURL(blob), download: `${state.recipe.name || "recipe"}.yaml` });
  link.click();
  URL.revokeObjectURL(link.href);
  say(`Saved ${link.download}`);
}

function loadExample(): void {
  replaceRecipe(parseRecipe(exampleRecipe));
  const bytes = new TextEncoder().encode(exampleInput);
  setInput(bytes, `${bytes.length} bytes`);
  say("Opened the example from the whitepaper");
}

export const header = h(
  "header",
  { class: "bar" },
  h("h1", {}, "Recipe editor"),
  h("span", { class: "catalogue" }, `catalogue ${catalogueReference}`),
  message,
  h("label", { class: "name" }, "Recipe name", nameInput),
  h(
    "label",
    { class: "button" },
    "Open recipe…",
    h("input", {
      type: "file",
      accept: ".yaml,.yml,.json,text/yaml,application/json",
      hidden: true,
      onChange: (e: Event) => {
        const input = e.target as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void openRecipeFile(file);
        input.value = "";
      },
    }),
  ),
  h("button", { class: "button", onClick: saveRecipeFile }, "Save recipe"),
  h("button", { class: "button", onClick: loadExample }, "Load example"),
);

subscribe("recipe", () => {
  if (document.activeElement !== nameInput) nameInput.value = state.recipe.name;
});
nameInput.value = state.recipe.name;
