import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { createBuildings } from '../src/buildings.ts';

const rectangle = (x, z, width, depth) => [
  [x, z], [x + width, z], [x + width, z + depth], [x, z + depth],
];

const building = (rings, floors = 2) => ({
  id: 'test', center: [20, 25], parts: [{ floors, rings }],
});

const heightAt = (group, x, z) => new Raycaster(new Vector3(x, 100, z), new Vector3(0, -1, 0))
  .intersectObject(group)[0]?.point.y;

test('courtyards remain open and roofs follow the sampled terrain', () => {
  const data = [building([rectangle(10, 15, 20, 20), rectangle(16, 21, 8, 8)])];
  const group = createBuildings(data, () => 16, false);
  assert.equal(heightAt(group, 20, 25), undefined);
  assert.ok(heightAt(group, 12, 17) > 21);
  const uphill = createBuildings(data, () => 29, false);
  assert.ok(Math.abs(heightAt(uphill, 12, 17) - heightAt(group, 12, 17) - 13) < 0.001);
});

test('both detail levels keep the roof silhouette and share each tile material', () => {
  const data = Array.from({ length: 10 }, (_, index) => building([rectangle(index * 25, 30, 18, 12)]));
  const low = createBuildings(data, () => 5, false);
  const high = createBuildings(data, () => 5, true);
  assert.ok(low.children.length > 0 && low.children.length <= 2);
  assert.ok(high.children.length > 0 && high.children.length <= 2);
  assert.ok(Math.abs(heightAt(high, 7, 35) - heightAt(low, 7, 35)) < 0.001);
  assert.equal(high.children[0].material, createBuildings(data, () => 5, true).children[0].material);
});

test('residential roof tiles keep their terracotta color beyond the detailed view', () => {
  const data = [building([rectangle(0, 0, 18, 12)])];
  const roofs = [true, false].map(detail => createBuildings(data, () => 0, detail).children[0].geometry);
  const finishes = roofs[0].getAttribute('buildingFinish').array;
  const tile = finishes.indexOf(5);
  assert.ok(tile >= 0);
  for (const mesh of roofs) {
    const color = mesh.getAttribute('color');
    assert.ok(color.getX(tile) > .5 && color.getX(tile) > color.getY(tile) * 2);
    assert.ok(color.getY(tile) > color.getZ(tile));
  }
});

test('detailed roofs keep separate finish codes from walls and sample the matching aerial tile', () => {
  const block = building([rectangle(12, 14, 20, 9)], 2);
  const texture = { name:'aerial' };
  const group = createBuildings([block], () => 0, true, {texture, x:0, z:0});
  const roof = group.children[0];
  const finishes = roof.geometry.getAttribute('buildingFinish').array;
  assert.ok(finishes.some(v => v === 5 || v === 9));
  const shader = {vertexShader:'', fragmentShader:'', uniforms:{}};
  roof.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.aerial.value,texture);
  assert.notEqual(roof.material, createBuildings([block], () => 0, true).children[0].material);
});
