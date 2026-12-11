import test from 'node:test';
import assert from 'node:assert/strict';
import {thawPlan} from '../thaw.js';

const R=[{n:'Hamburguesas',req:['carne','pan']},{n:'Ensalada',req:['lechuga']},{n:'Pollo al horno',req:['pollo','patata']}];

test('avisa por día de pollo y carne picada',()=>{
  assert.deepEqual(thawPlan([[0,1],[1,null],[2,0]],R),{0:['Carne picada para Hamburguesas (comida)'],2:['Pollo para Pollo al horno (comida)','Carne picada para Hamburguesas (cena)']});
});
test('omite los huecos de sobras',()=>{
  assert.deepEqual(thawPlan([[2,0]],R,(d,s)=>s===0),{0:['Carne picada para Hamburguesas (cena)']});
});
test('sin plan devuelve vacío',()=>assert.deepEqual(thawPlan(null,R),{}));
