// Look for repeated straight rules in both directions. Count a thick rule once.
function rules(image: ImageData, vertical: boolean, mask?: Uint8Array) {
  const { data, width, height } = image;
  const length = vertical ? height : width;
  const step = vertical ? width : 1;
  const minimum = Math.max(32, Math.ceil(width / 24));
  let count = 0;
  // Thick bands (e.g. inverted headers) are content, not rules.
  const maxThickness = Math.max(4, Math.ceil(width / 200));
  const breadth = vertical ? width : height;
  const offset = maxThickness * (vertical ? 1 : width);
  let previous = -2;
  for (let i = 0; i < breadth; i++) {
    const start = vertical ? i : i * width;
    let run = 0;
    let thin = 0;
    for (let j = 0; j <= length; j++) {
      const index = start + j * step;
      if (j < length && data[4 * index + 1] < 185) {
        run++;
        if (
          (i < maxThickness || data[4 * (index - offset) + 1] >= 185) &&
          (i + maxThickness >= breadth || data[4 * (index + offset) + 1] >= 185)
        )
          thin++;
        continue;
      }
      if (run >= minimum && thin > run / 2) {
        if (i > previous + 1) count++;
        previous = i;
        if (mask) {
          for (let k = 1; k <= run; k++) {
            const pixel = index - k * step;
            mask[pixel >>> 3] |= 1 << (pixel & 7);
          }
        }
      }
      run = thin = 0;
    }
  }
  return count;
}

export function hasGrid(image: ImageData) {
  return rules(image, false) >= 5 && rules(image, true) >= 3;
}

export function clearGrid(image: ImageData) {
  // Detect both axes before whitening intersections. Never modify the viewer's canvas.
  const pixels = image.width * image.height;
  const mask = new Uint8Array(Math.ceil(pixels / 8));
  if (rules(image, false, mask) < 5 || rules(image, true, mask) < 3) return false;
  for (let i = 0; i < pixels; i++) {
    if (mask[i >>> 3] & (1 << (i & 7))) image.data.fill(255, i * 4, i * 4 + 4);
  }
  return true;
}

export function tableScale(width: number, height: number) {
  return Math.min(3600 / Math.max(width, height), Math.sqrt(6400000 / (width * height)), 6);
}
