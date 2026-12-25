import test from "node:test";
import assert from "node:assert/strict";
import { calculateAngle, distance2D, computePoseAngles, hasSignificantChange } from "../public/vision-geometry.js";

test("joint angle calculation returns normalized degrees", () => {
  assert.equal(calculateAngle({x:0,y:0},{x:1,y:0},{x:1,y:1}),90);
  assert.equal(calculateAngle(null,{x:0,y:0},{x:1,y:1}),null);
});

test("hand pinch distance and pose angles are structured", () => {
  assert.equal(distance2D({x:0,y:0},{x:3,y:4}),5);
  const points=Array.from({length:33},()=>({x:0,y:0,z:0}));
  points[23]={x:0,y:1};points[11]={x:0,y:0};points[13]={x:1,y:0};points[15]={x:1,y:1};
  const result=computePoseAngles(points,[]);
  assert.equal(result.leftElbow,90);
  assert.equal(hasSignificantChange({leftElbow:90},{leftElbow:120}),true);
});
