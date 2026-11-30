import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateExpression } from '../src/lib/domain/calculator.ts';

test('calculator respects precedence and left association without rounding intermediate fractions', () => {
  for (const [expression, total] of [['2+3*4', '14'], ['24/4*2', '12'], ['1/3*3', '1'], ['2/3', '0.6666666666666667'], ['-2×−3+1', '7'], ['.5 + 10.25', '10.75']]) {
    assert.deepEqual(calculateExpression(expression), { total, complete: true }, expression);
  }
});

test('calculator gates incomplete, invalid and bounded expressions', () => {
  for (const expression of ['', '-', '.', '2+', '1/']) assert.equal(calculateExpression(expression).complete, false, expression);
  for (const expression of ['1/0', '2÷−0', '1e2', '(2+3)', '1000000000001', '1000000000000+1', '1'.repeat(513), null]) {
    assert.equal(typeof calculateExpression(expression).error, 'string', String(expression));
  }
  assert.deepEqual(calculateExpression('1000000000000'), { total: '1000000000000', complete: true });
  assert.deepEqual(calculateExpression('0.000000000000000001/3*3'), { total: '0.000000000000000001', complete: true });
});

test('reset compares decimal values exactly including signed zero and long differences', async () => {
  const { equalDecimals } = await import('../src/lib/domain/calculator.ts');
  for (const [left, right] of [['10', '10.00'], ['-.0', '0'], ['001.20', '1.2'], ['.5', '0.50']]) assert.equal(equalDecimals(left, right), true);
  assert.equal(equalDecimals('10.000000000000000001', '10'), false);
});
