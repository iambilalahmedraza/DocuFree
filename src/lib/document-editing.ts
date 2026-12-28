import type { Node as PMNode } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";

export type Match = { from: number; to: number };
export function textMatches(
  doc: PMNode,
  query: string,
  matchCase = false,
): Match[] {
  if (!query || query.length > 500) return [];
  const term = query;
  const matches: Match[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, "", "\u0000");
    // Lowercasing can expand a Unicode codepoint; search with regex /iu to retain offset lengths.
    const needle = term.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(needle, matchCase ? "gu" : "giu");
    for (const m of text.matchAll(regex)) {
      matches.push({
        from: pos + 1 + m.index,
        to: pos + 1 + m.index + m[0].length,
      });
      if (matches.length >= 5000) return false;
    }
    return false;
  });
  return matches.slice(0, 5000);
}
export function selectMatch(editor: Editor, match: Match) {
  editor.view.dispatch(
    editor.state.tr
      .setSelection(
        TextSelection.create(editor.state.doc, match.from, match.to),
      )
      .scrollIntoView(),
  );
  editor.view.focus();
}
export function replaceMatches(
  editor: Editor,
  matches: Match[],
  replacement: string,
) {
  if (!matches.length) return;
  let transaction = editor.state.tr;
  for (const match of [...matches].reverse())
    transaction = transaction.insertText(replacement, match.from, match.to);
  editor.view.dispatch(transaction);
}
