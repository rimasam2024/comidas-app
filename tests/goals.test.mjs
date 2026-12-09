import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestGoals,avgReadings,tapeIndices} from '../body.js';

test('usa metabolismo medido',()=>{
  const g=suggestGoals({bmr_kcal:1600,weight_kg:70,activity:1.5});
  assert.equal(g.bmr,1600);assert.equal(g.method,'medido');assert.equal(g.tdee,2400);
});
test('estima Katch-McArdle',()=>{
  const g=suggestGoals({weight_kg:80,fat_pct:20});
  assert.equal(g.bmr,1752.4);assert.equal(g.method,'Katch-McArdle');
});
test('estima Mifflin-St Jeor',()=>{
  const g=suggestGoals({weight_kg:80,height_cm:180,age:30,sex:'h'});
  assert.equal(g.bmr,1780);assert.equal(g.method,'Mifflin-St Jeor');
});
test('sin datos devuelve null',()=>assert.equal(suggestGoals({}),null));
test('promedia lecturas de cinta y solicita tercera si difieren',()=>{
  assert.deepEqual(avgReadings([85,85.6]),{value:85.3,needThird:false});
  assert.deepEqual(avgReadings([85,86.5]),{value:85.8,needThird:true});
  assert.deepEqual(avgReadings([85,86.5,85.4]),{value:85.4,needThird:false});
});
test('calcula índices de cinta para hombre',()=>{
  const i=tapeIndices({sex:'h',height_cm:180,neck_cm:38,waist_cm:85,weight_kg:80});
  assert.equal(i.navyFat.value,16.1);assert.equal(i.rfm.value,21.6);assert.equal(i.whtr.value,.47);assert.equal(i.whtr.label,'Saludable');assert.equal(i.bmi.value,24.7);
});
test('calcula índices de cinta para mujer y omite grasa Marina sin sexo',()=>{
  const i=tapeIndices({sex:'m',height_cm:165,neck_cm:32,waist_cm:70,hip_cm:95});
  assert.equal(i.navyFat.value,24.9);assert.equal(i.whr.value,.74);assert.equal(i.whr.label,'Sin riesgo');
  assert.equal(tapeIndices({height_cm:165,neck_cm:32,waist_cm:70}).navyFat.value,null);
});
