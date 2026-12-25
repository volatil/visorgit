const test = require('node:test');
const assert = require('node:assert/strict');
const { readZoomPercent, isZoomPercent } = require('../src/zoom');

test('convierte los niveles de zoom anteriores al porcentaje disponible más cercano', () => {
  assert.deepEqual([-2, -1, 0, 1, 2, 3].map(zoomLevel => readZoomPercent({ zoomLevel })),
    [70, 85, 100, 120, 145, 150]);
});

test('conserva los pasos del deslizador y descarta valores de zoom inválidos', () => {
  for (let zoomPercent = 50; zoomPercent <= 150; zoomPercent += 5) {
    assert.equal(readZoomPercent({ zoomPercent, zoomLevel: 1 }), zoomPercent);
  }
  for (const value of [undefined, null, '75', 45, 52, 155, NaN]) {
    assert.equal(isZoomPercent(value), false);
    assert.equal(readZoomPercent({ zoomPercent: value }), 100);
  }
  assert.equal(readZoomPercent(null), 100);
  assert.equal(readZoomPercent({ zoomLevel: 4 }), 100);
});
