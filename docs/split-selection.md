# Split selection

## Selection after a split

`selectSplitResults(engine)` subscribes to Elah's `clip:split` event. It selects
both resulting clip IDs after the current edit completes. Multiple splits in
one command select all surviving results. A rolled-back split leaves selection
unchanged.

The subscription covers the S shortcut, **Split at playhead** in clip controls,
and agent splits. The existing `selected_clip_ids` request field includes both
halves in the next command. Planner operations and `applyOps` are unchanged.

## Verification

With Vite running, run the split selection check:

```bash
CHROME_PATH=/path/to/chrome node tests/split-selection.mjs
```

Omit `CHROME_PATH` when Playwright Chromium is installed. The split check covers
keyboard, menu and agent cuts, command context, undo, redo, multiple cuts, and
rollback. Before the fix, it failed with one selected half instead of two.
