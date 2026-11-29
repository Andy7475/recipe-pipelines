// The editor's recipe checker: what the editor shows next to each step.

import { describe, expect, it } from "vitest";

import { checkRecipe } from "../src/editor/checker";
import type { Recipe, Step } from "../src/runtime/recipe";
import type { Field } from "../src/runtime/value";

const people = new TextEncoder().encode("id,full_name,sex\n1,Ana Silva,F\n2,Ben Okoro,M\n");

const read: Step = { op: "csv.read@1", args: { delimiter: ",", headerRow: true }, disabled: false };
const rename = (field: string, newName: string): Step => ({
  op: "field.rename@1",
  args: { field, newName },
  disabled: false,
});
const convert = (field: string, extra: Record<string, unknown> = {}): Step => ({
  op: "field.convert@1",
  args: { field, to: "integer", onFailure: "stop", onEmptyString: "setNull", ...extra },
  disabled: false,
});
const withBadId = new TextEncoder().encode("id,name\n1,Ana\nx,Ben\n");
const recipe = (...steps: Step[]): Recipe => ({ name: "test", catalogue: "core@0.1", steps });
const names = (fields: Field[] | null) => fields?.map((f) => `${f.name}:${f.type}`) ?? null;

describe("checkRecipe", () => {
  it("gives the schema after each step", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name")), people);
    expect(names(views[0].outputFields)).toEqual(["id:string", "full_name:string", "sex:string"]);
    expect(names(views[1].outputFields)).toEqual(["id:string", "name:string", "sex:string"]);
  });

  it("offers a field argument the fields that exist before the step", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name"), rename("sex", "gender")), people);
    expect(names(views[1].pickerFields.field)).toEqual(["id:string", "full_name:string", "sex:string"]);
    expect(names(views[2].pickerFields.field)).toEqual(["id:string", "name:string", "sex:string"]);
  });

  it("marks a renamed field, by position", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name")), people);
    expect(views[0].changes).toEqual([]);
    expect(views[1].changes).toEqual([{ index: 1, kind: "renamed", from: "full_name" }]);
  });

  it("names the step after which a field no longer exists", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name"), rename("full_name", "given")), people);
    expect(views[1].error).toBeNull();
    expect(views[2].error).toMatchObject({
      code: "fieldNotFound",
      step: 3,
      field: "full_name",
      message: "field full_name does not exist after step 2",
    });
  });

  it("gives the table after each step", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name")), people);
    const value = views[1].value;
    expect(value?.kind === "table" && value.table.rows).toEqual([
      ["1", "Ana Silva", "F"],
      ["2", "Ben Okoro", "M"],
    ]);
  });

  it("does not run or check the steps after a step whose output is unknown", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "sex"), rename("id", "person_id")), people);
    expect(views[1].error).toMatchObject({ code: "fieldExists", step: 2, field: "sex" });
    expect(views[2]).toMatchObject({ notRun: true, error: null, value: null, outputFields: null });
  });

  it("reports a step that needs a table but gets bytes", () => {
    const views = checkRecipe(recipe(rename("a", "b")), people);
    expect(views[0].error).toMatchObject({ code: "valueTypeMismatch", step: 1 });
  });
});

describe("checkRecipe with conversions", () => {
  it("marks a field whose type a step changed", () => {
    const views = checkRecipe(recipe(read, convert("id")), people);
    expect(views[1].changes).toEqual([{ index: 0, kind: "typeChanged", from: "id" }]);
  });

  it("offers a field argument only the field types it accepts", () => {
    const views = checkRecipe(recipe(read, convert("id"), convert("sex")), people);
    expect(names(views[2].pickerFields.field)).toEqual(["full_name:string", "sex:string"]);
  });

  it("lists the cells a conversion failure set to null, in that step and the steps after it", () => {
    const views = checkRecipe(recipe(read, convert("id", { onFailure: "setNull" }), rename("name", "given")), withBadId);
    expect(views[1].failures).toEqual([{ row: 2, field: "id", value: "x" }]);
    expect(views[1].failedCells).toEqual([{ row: 2, index: 0 }]);
    expect(views[2].failures).toEqual([]);
    expect(views[2].failedCells).toEqual([{ row: 2, index: 0 }]);
  });

  it("still checks later steps when a step stops on the data", () => {
    const views = checkRecipe(recipe(read, convert("id"), rename("name", "given"), rename("missing", "x")), withBadId);
    expect(views[1].error).toMatchObject({ code: "conversionFailure", step: 2, row: 2, field: "id" });
    expect(views[2]).toMatchObject({ error: null, value: null });
    expect(names(views[2].outputFields)).toEqual(["id:integer", "given:string"]);
    expect(views[3].error).toMatchObject({
      code: "fieldNotFound",
      message: "field missing does not exist after step 3",
    });
  });
});

describe("checkRecipe with disabled steps", () => {
  const off = (step: Step): Step => ({ ...step, disabled: true });

  it("passes the fields through a disabled step unchanged", () => {
    const views = checkRecipe(recipe(read, off(rename("full_name", "name")), rename("full_name", "given")), people);
    expect(views[1]).toMatchObject({ disabled: true, error: null, changes: [] });
    expect(names(views[1].outputFields)).toEqual(["id:string", "full_name:string", "sex:string"]);
    expect(views[2].error).toBeNull();
    expect(names(views[2].outputFields)).toEqual(["id:string", "given:string", "sex:string"]);
  });

  it("does not check a disabled step", () => {
    const views = checkRecipe(recipe(read, off(rename("missing", "x"))), people);
    expect(views[1].error).toBeNull();
  });

  it("names the last enabled step in a broken-reference message", () => {
    const views = checkRecipe(
      recipe(read, rename("full_name", "name"), off(rename("sex", "gender")), rename("full_name", "x")),
      people,
    );
    expect(views[3].error?.message).toBe("field full_name does not exist after step 2");
  });
});
