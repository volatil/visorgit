function isZoomPercent(value) {
  return Number.isInteger(value) && value >= 50 && value <= 150 && value % 5 === 0;
}

function readZoomPercent(state) {
  if (isZoomPercent(state?.zoomPercent)) return state.zoomPercent;
  // Electron scales each legacy zoom level by 1.2.
  const level = state?.zoomLevel;
  if (!Number.isInteger(level) || level < -2 || level > 3) return 100;
  return Math.min(150, Math.round(100 * 1.2 ** level / 5) * 5);
}

module.exports = { readZoomPercent, isZoomPercent };
