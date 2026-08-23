## TODO

### `RawData`'s keys are required, but no real dump has all of them

`gen-prototypes.ts` emits every prototype type as a required member:

```ts
export interface RawData {
  accumulator: Record<string, AccumulatorPrototype>;
  ...
```

259 of them, and nothing in the wild carries the full set — `data.raw` only contains a table for a
prototype type that the install actually defines. Measured against `allKeys`:

| dump                                                | tables present | `allKeys` absent | keys not in `allKeys` |
| --------------------------------------------------- | -------------- | ---------------- | --------------------- |
| `raw-script-output/` (2.0 + Space Age)              | 248            | 11               | 0                     |
| Bob's + Angel's, 2.73 (`factorio-ballet`'s dataset) | 225            | 34               | 0                     |
| `raw-110/`                                          | 193            | 77               | 11                    |

`animation`, `mod-data` and `sound` are absent from all three. The 2.73 set is missing everything
Space Age adds (`asteroid`, `agricultural-tower`, `cargo-bay`, `space-platform-hub`, ...) plus item
subtypes nothing in that mod set happens to use (`item-with-label`, `item-with-tags`,
`item-with-inventory`) — i.e. absences are not exotic, a plain unmodded install has 11 of them.

So `raw['plant']` is typed as a `Record` and is `undefined` at runtime, and the compiler thinks the
`?? {}` a caller needs is dead code. Consumers either write the guard and get told it is
unnecessary, or skip it and crash on someone else's dump.

**Fix**: emit the members optional.

```diff
-  const render = `'${proto.typename}': Record<${key}, ${proto.name}>;`;
+  const render = `'${proto.typename}'?: Record<${key}, ${proto.name}>;`;
```

Ripple, worth thinking about before doing it:

- Every consumer needs `?? {}` on every table access, including the common ones (`raw.recipe`,
  `raw.technology`, `raw.fluid`). That is the point, but it is churn, and it makes the README's
  first example noisier.
- `?? {}` interacts badly with `Object.values`/`Object.entries` inference: a union of table types
  plus `{}` resolves to the `(o: {}) => any[]` overload, so a loop body over
  `Object.values(raw[key] ?? {})` silently stops being type-checked. `?? EMPTY` where
  `const EMPTY: Record<string, never> = {}` keeps the element type, as does a typed helper
  (`valuesOf`); worth documenting alongside, because the un-typed version looks identical.
- Consider whether `allKeys` should stay `(keyof RawData)[]` — `raw-110` has 11 tables the current
  API has no name for at all (`noise-layer`, `flying-text`, `curved-rail`, `mining-tool`,
  `finish-the-game-achievement`, ...), so a dump is not guaranteed to be a subset of `keyof RawData`
  either. An index signature for unknown keys would say that, at the cost of killing typo
  detection.

Repro: `node -e` over any dump, comparing `Object.keys(raw)` against the exported `allKeys`.
