<!-- SPDX-License-Identifier: Apache-2.0 -->
This folder holds the sample graphs and the JSON snapshots that the canvas designer tests read. The snapshots are
reviewed by hand: when one changes, a person reads the diff and confirms it is meant before it is committed. It holds no `*.test.js` file, so
the `npm test` glob runs nothing from it.
