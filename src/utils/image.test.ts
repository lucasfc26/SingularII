import { describe, expect, it } from 'vitest';
import { clampView, cropSource, zoomView, type CropView } from './image';

const base: CropView = { width: 1000, height: 500, frame: 250, zoom: 1, x: 0, y: 0 };

describe('avatar crop', () => {
  it('centers the short side at zoom 1', () => {
    // short side (500) fills the 250 px frame: scale 0.5, centered square of 500 px
    expect(cropSource(base)).toEqual({ sx: 250, sy: 0, side: 500 });
  });

  it('moving the image right shows more of its left side', () => {
    const { sx } = cropSource({ ...base, x: 50 }); // 50 screen px = 100 image px
    expect(sx).toBe(150);
  });

  it('never leaves the frame uncovered', () => {
    const v = clampView({ ...base, x: 9999, y: -9999 });
    // image is 500×250 on screen: it can move 125 px sideways and not at all vertically
    expect(v.x).toBe(125);
    expect(v.y).toBe(0);
    expect(cropSource(v)).toEqual({ sx: 0, sy: 0, side: 500 });
  });

  it('keeps the zoom in range', () => {
    expect(clampView({ ...base, zoom: 0.2 }).zoom).toBe(1);
    expect(clampView({ ...base, zoom: 10 }).zoom).toBe(4);
  });

  it('zooming in keeps the framed center and shrinks the crop', () => {
    const moved = { ...base, x: 60 };
    const before = cropSource(moved);
    const after = cropSource(zoomView(moved, 2));
    expect(after.side).toBe(250);
    // same center point of the image
    expect(after.sx + after.side / 2).toBeCloseTo(before.sx + before.side / 2);
  });
});
