import { runOp } from './core.mjs';
import { boardOp } from './board.mjs';

// Placements can move a frame across pages without rewriting its design history.
export async function documentView(root, positions) {
  const [doc, board] = await Promise.all([runOp(root, 'list'), positions ?? boardOp(root, 'board', {})]);
  const byFrame = new Map(board.map((p) => [p.frame, p]));
  for (const frame of doc.frames) {
    const placement = byFrame.get(frame.id);
    if (!placement) continue;
    frame.page = placement.page;
    frame.scratch = placement.page === null;
  }
  return doc;
}
