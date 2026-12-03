// Scene composer. Fixed order up front, one sorted pass for objects and cars:
//   1. sea, shoreline shelf, land, ground speckle
//   2. road surface, kerbs, markings, start/finish gantry, shortcut, wet band
//   3. every scenery object and car merged by ground depth
//   4. lighthouse and atmosphere

import { drawTerrain, drawGroundDetail } from './terrain.js';
import { drawRoad, drawShortcut, drawWetBand } from './road.js';
import { drawBridgeWater, drawBridgeDeck } from './bridge.js';
import { drawCar } from './cars.js';
import { drawNosPickups } from './nos.js';
import { drawWaveCrest } from './wave.js';
import { drawLighthouse } from './lighthouse.js';
import { depthOf } from './projection.js';
import { drawCloudShadows, drawGulls } from './life.js';
import { SAND_ZONE } from './track-surface.js';
import {
  drawPalm, drawRock, drawBush, drawBanner, drawLamp, drawSign, drawBoat, drawPost, drawStand, drawKaramba,
  drawBeachProp,
} from './environment.js';

export function renderScene(ctx, view, proj, world, t) {
  const { track, halfWidth, scenery, cars, tide, coast, nosPickups, wave } = world;

  drawTerrain(ctx, proj, view, coast, tide, t);
  drawGroundDetail(ctx, proj, coast, t);

  // Zone C: the water the bridge spans must be painted before the deck and its parapets.
  drawBridgeWater(ctx, proj, track, halfWidth, t, tide);

  drawRoad(ctx, track, proj, halfWidth, t, tide);
  drawShortcut(ctx, track, proj, halfWidth, SAND_ZONE);
  drawWetBand(ctx, track, proj, halfWidth, 0.575, 0.712, tide);

  // The deck itself, on top of the tarmac so the crossing is unmistakable.
  drawBridgeDeck(ctx, proj, track, halfWidth, t);
  // Wave crest on top of the deck so a crest on the bridge span stays visible.
  drawWaveCrest(ctx, proj, track, wave, halfWidth, t);

  if (nosPickups) drawNosPickups(ctx, proj, nosPickups, t);

  const items = [];
  const push = (x, y, draw) => items.push({ d: depthOf(x, y), draw });

  for (const bt of scenery.boats) push(bt.x, bt.y, () => drawBoat(ctx, proj, bt, t));
  for (const k of scenery.karamba) push(k.x, k.y, () => drawKaramba(ctx, proj, k, t));
  for (const rk of scenery.rocks) push(rk.x, rk.y, () => drawRock(ctx, proj, rk));
  for (const bs of scenery.bushes) push(bs.x, bs.y, () => drawBush(ctx, proj, bs));
  for (const st of scenery.stands) push(st.x, st.y, () => drawStand(ctx, proj, st, t));
  for (const p of scenery.palms) push(p.x, p.y, () => drawPalm(ctx, proj, p, t));
  for (const bn of scenery.banners) push(bn.x, bn.y, () => drawBanner(ctx, proj, bn));
  for (const lp of scenery.lamps) push(lp.x, lp.y, () => drawLamp(ctx, proj, lp));
  for (const sg of scenery.signs) push(sg.x, sg.y, () => drawSign(ctx, proj, sg));
  for (const pt of scenery.posts) push(pt.x, pt.y, () => drawPost(ctx, proj, pt));
  for (const bp of scenery.beach) push(bp.x, bp.y, () => drawBeachProp(ctx, proj, bp, t));
  for (const c of cars) push(c.x, c.y, () => drawCar(ctx, proj, c, t, c.isPlayer));

  items.sort((a, b) => a.d - b.d);
  for (const it of items) it.draw();

  drawLighthouse(ctx, proj, t + 2);

  // Life: cloud shadows over the ground, gulls over the water.
  drawCloudShadows(ctx, view, t * 0.8);
  drawGulls(ctx, view, t);

  // Golden-hour key light: warm from the top-left, cool shade toward the bottom-right.
  const warm = ctx.createLinearGradient(view.w * 0.15, 0, view.w * 0.95, view.h);
  warm.addColorStop(0, 'rgba(255,198,128,0.30)');
  warm.addColorStop(0.45, 'rgba(255,170,110,0.08)');
  warm.addColorStop(1, 'rgba(10,38,58,0.22)');
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.restore();

  const g = ctx.createRadialGradient(view.w / 2, view.h * 0.58, view.h * 0.46, view.w / 2, view.h * 0.58, view.h * 1.02);
  g.addColorStop(0, 'rgba(4,22,32,0)');
  g.addColorStop(1, 'rgba(3,14,21,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.w, view.h);
}
