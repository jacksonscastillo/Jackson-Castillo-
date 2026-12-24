// index.html has no build step, so every local script must run in a browser as written:
// plain JavaScript (no JSX, no import/export), loaded in dependency order.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

function load() {
  const calls = [];
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState: (initial) => [initial === false ? true : initial, () => {}], // open every drawer
  };
  const window = {};
  const context = vm.createContext({
    window, React, document: { getElementById: (id) => id },
    ReactDOM: { createRoot: () => ({ render: (el) => calls.push(el) }) },
  });
  const scripts = [...read('index.html').matchAll(/<script src="\.\/([^"]+)"><\/script>/g)].map((m) => m[1]);
  for (const src of scripts) vm.runInContext(read(src), context, { filename: src });
  return { calls, window };
}

const expand = (el) => {
  if (Array.isArray(el)) return el.map(expand).join('');
  if (el === null || el === undefined || typeof el === 'boolean') return '';
  if (typeof el !== 'object') return String(el);
  return typeof el.type === 'function' ? expand(el.type(el.props)) : expand(el.props.children);
};

test('index.html scripts load in order and render the fund page', () => {
  const { calls } = load();
  assert.equal(calls.length, 1);
  assert.match(expand(calls[0]), /Risk Adjusted Fund Analysis/);
});

test('every fund renders as an open card', () => {
  const { window: { NMIS } } = load();
  const funds = Object.values(NMIS.FUNDS).flatMap((byRisk) => Object.values(byRisk)).flat();
  assert.ok(funds.length > 0);
  for (const fund of funds) assert.ok(expand(NMIS.FundCard({ fund })).includes(fund.rationale), fund.ticker);
});
