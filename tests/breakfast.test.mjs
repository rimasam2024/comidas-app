import test from 'node:test';
import assert from 'node:assert/strict';
import {bfTotals,bfName,cleanItems,bfEmpty,BF_ITEMS} from '../breakfast.js';

test('suma macros de 2 tostadas con aceite y café con leche',()=>{
  const t=bfTotals({tostada:2,aove:1,cafeleche:1});
  assert.deepEqual(t,{kcal:80*2+90+90,protein:6+6,carbs:30+9,fat:2+10+3});
});
test('ignora ids desconocidos y cantidades inválidas',()=>{
  assert.deepEqual(cleanItems({tostada:2,hack:3,huevo:-1,leche:'x',fruta:99}),{tostada:2,fruta:10});
  assert.ok(bfEmpty(null)&&bfEmpty([])&&bfEmpty({x:1}));
});
test('nombre legible y dentro de 80 caracteres',()=>{
  assert.equal(bfName({tostada:2,tomate:1,cafeleche:1}),'Desayuno: 2 tostada, tomate triturado, café con leche');
  const todo=Object.fromEntries(BF_ITEMS.map(x=>[x[0],1.5]));
  assert.ok(bfName(todo).length<=80);
});
test('ids únicos',()=>assert.equal(new Set(BF_ITEMS.map(x=>x[0])).size,BF_ITEMS.length));
