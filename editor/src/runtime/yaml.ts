// Reading recipe files with our own rules for values (ADR 0003), on top of the yaml package's syntax tree.
//
// - A quoted value is a string.
// - An unquoted value is null (`null`, `~` or nothing), a boolean (`true`, `false`), an integer
//   (`0` or `-?[1-9][0-9]*` with absolute value at most 2^53 - 1), or else a string.
// - Tags, anchors, aliases, keys that are not text, duplicate keys, more than one document, and
//   characters that YAML does not allow in a file are errors.
//
// The failsafe schema leaves every scalar as text, so the yaml package resolves no types itself.

import { type Node, isAlias, isMap, isScalar, isSeq, parseAllDocuments } from "yaml";

/** Characters YAML 1.2 does not allow in a file (outside c-printable). Lone surrogates match too. */
const NOT_PRINTABLE = /[^\t\n\r\x20-\x7E\x85\xA0-퟿-�\u{10000}-\u{10FFFF}]/u;

/** Reads YAML (or JSON) text into a JSON value. Throws an Error that says what is wrong. */
export function readYaml(text: string): unknown {
  if (text.startsWith("﻿")) text = text.slice(1);
  const bad = NOT_PRINTABLE.exec(text);
  if (bad) {
    const code = bad[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
    throw new Error(
      `the file contains the character U+${code}, which YAML does not allow; write it as an escape in a double-quoted string`,
    );
  }
  const documents = parseAllDocuments(text, { schema: "failsafe", uniqueKeys: false });
  if (!Array.isArray(documents)) throw new Error("the file is empty");
  if (documents.length === 0) throw new Error("the file is empty");
  if (documents.length > 1) throw new Error("the file holds more than one YAML document");
  const [document] = documents;
  if (document.errors.length > 0) throw new Error(`the file is not valid YAML: ${document.errors[0].message}`);
  return node(document.contents);
}

/** The value of an unquoted scalar. */
function plain(text: string): unknown {
  if (text === "" || text === "~" || text === "null") return null;
  if (text === "true") return true;
  if (text === "false") return false;
  if (/^(0|-?[1-9][0-9]*)$/.test(text)) {
    const n = BigInt(text);
    if (n <= BigInt(Number.MAX_SAFE_INTEGER) && n >= -BigInt(Number.MAX_SAFE_INTEGER)) return Number(n);
  }
  return text;
}

function noAnchorOrTag(n: Node): void {
  if (n.anchor) throw new Error("YAML anchors are not allowed in a recipe file");
  if (n.tag) throw new Error(`YAML tags are not allowed in a recipe file (found ${n.tag})`);
}

function node(n: unknown): unknown {
  if (n === null || n === undefined) return null;
  if (isAlias(n)) throw new Error("YAML aliases are not allowed in a recipe file");
  if (isScalar(n)) {
    noAnchorOrTag(n);
    const text = String(n.value ?? "");
    return n.type === "PLAIN" ? plain(text) : text;
  }
  if (isSeq(n)) {
    noAnchorOrTag(n);
    return n.items.map(node);
  }
  if (isMap(n)) {
    noAnchorOrTag(n);
    const out: Record<string, unknown> = {};
    for (const pair of n.items) {
      let key: string;
      if (pair.key === null || pair.key === undefined) {
        key = "";
      } else if (isScalar(pair.key)) {
        noAnchorOrTag(pair.key);
        key = String(pair.key.value ?? "");
      } else {
        throw new Error("a key must be text, not a list or a mapping");
      }
      if (Object.hasOwn(out, key)) throw new Error(`the key ${key} appears twice`);
      out[key] = node(pair.value);
    }
    return out;
  }
  throw new Error("unexpected YAML node");
}
