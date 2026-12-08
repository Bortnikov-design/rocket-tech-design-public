import assert from 'node:assert/strict';
import test from 'node:test';
import {asArtifactFill} from './fill.mjs';

test('imported translucent axis color uses the consumer solid-fill schema', () => {
  const color={type:'rgb',value:'#6E6E6E',transform:{opacity:.65}};
  const line={fill:asArtifactFill(color),width:1};
  assert.equal(line.fill.type,'solid');
  assert.equal(line.fill.color.transform.opacity,.65);
  assert.equal(line.fill.color.value,'#6E6E6E');
  assert.deepEqual(color,{type:'rgb',value:'#6E6E6E',transform:{opacity:.65}});
});

test('gradient stops remain ColorConfig, while nested FillConfig stays unchanged', () => {
  const color={type:'theme',value:'accent1',transform:{opacity:.4}};
  const gradient={type:'gradient',stops:[{offset:0,color}]};
  assert.equal(asArtifactFill(gradient),gradient);
  assert.equal(asArtifactFill(gradient).stops[0].color,color);
  const solid={type:'solid',color};
  assert.equal(asArtifactFill(solid),solid);
  assert.equal(asArtifactFill('#6E6E6E/65'),'#6E6E6E/65');
  assert.equal(asArtifactFill('none'),'none');
});
