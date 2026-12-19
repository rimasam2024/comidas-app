import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRecipe,parseDuration,normalizeUrl,isPrivateHost} from '../supabase/functions/import-recipe/extract.js';

const page=(ld,extra='')=>`<html><head><title>Web</title>${extra}<script type="application/ld+json">${JSON.stringify(ld)}</script></head></html>`;
const REC={'@type':'Recipe',name:'Tortilla &amp; cebolla',image:['https://x.test/a.jpg'],recipeYield:'4 raciones',totalTime:'PT1H15M',
  recipeIngredient:['4 patatas','6 huevos','1&nbsp;cebolla'],
  recipeInstructions:[{'@type':'HowToStep',text:'Pela las patatas.'},{'@type':'HowToSection',itemListElement:[{'@type':'HowToStep',text:'Fríe.'},{'@type':'HowToStep',text:'Cuaja.'}]}],
  nutrition:{calories:'350 kcal',proteinContent:'12,5 g',carbohydrateContent:'30 g',fatContent:'18 g'}};

test('extrae receta de JSON-LD directo',()=>{
  const r=extractRecipe(page(REC));
  assert.equal(r.name,'Tortilla & cebolla');
  assert.deepEqual(r.ingredients,['4 patatas','6 huevos','1 cebolla']);
  assert.deepEqual(r.steps,['Pela las patatas.','Fríe.','Cuaja.']);
  assert.equal(r.minutes,75);assert.equal(r.servings,4);
  assert.equal(r.kcal,350);assert.equal(r.protein,12.5);assert.equal(r.carbs,30);assert.equal(r.fat,18);
  assert.equal(r.image,'https://x.test/a.jpg');assert.equal(r.complete,true);
});
test('encuentra la receta dentro de @graph y con @type array',()=>{
  const r=extractRecipe(page({'@context':'https://schema.org','@graph':[{'@type':'WebSite'},{...REC,'@type':['Recipe','Thing']}]}));
  assert.equal(r.ingredients.length,3);
});
test('instrucciones como texto con saltos de línea',()=>{
  const r=extractRecipe(page({...REC,recipeInstructions:'Paso uno.<br>Paso dos.\nPaso tres.'}));
  assert.deepEqual(r.steps,['Paso uno.','Paso dos.','Paso tres.']);
});
test('suma prepTime y cookTime si no hay totalTime; og:image si falta imagen',()=>{
  const {totalTime,image,...rest}=REC;
  const r=extractRecipe(page({...rest,prepTime:'PT15M',cookTime:'PT30M'},'<meta property="og:image" content="https://x.test/og.jpg">'));
  assert.equal(r.minutes,45);assert.equal(r.image,'https://x.test/og.jpg');
});
test('devuelve null sin receta o con JSON roto',()=>{
  assert.equal(extractRecipe('<html></html>'),null);
  assert.equal(extractRecipe('<script type="application/ld+json">{roto</script>'),null);
  assert.equal(extractRecipe(page({'@type':'Article',name:'x'})),null);
});
test('receta incompleta se marca como no completa',()=>{
  const r=extractRecipe(page({...REC,recipeInstructions:undefined}));
  assert.equal(r.complete,false);
});
test('parseDuration',()=>{
  assert.equal(parseDuration('PT20M'),20);assert.equal(parseDuration('P0DT1H'),60);assert.equal(parseDuration('basura'),null);assert.equal(parseDuration('PT0M'),null);
});
test('normalizeUrl quita seguimiento y rechaza esquemas no http',()=>{
  assert.equal(normalizeUrl('https://a.test/r?utm_source=x&id=2#top'),'https://a.test/r?id=2');
  assert.throws(()=>normalizeUrl('file:///etc/passwd'));assert.throws(()=>normalizeUrl('javascript:alert(1)'));assert.throws(()=>normalizeUrl('no es url'));
});
test('isPrivateHost bloquea redes internas',()=>{
  for(const h of ['localhost','127.0.0.1','10.0.0.5','192.168.1.1','172.20.0.1','169.254.169.254','0.0.0.0','::1','[::1]','fd00::1','::ffff:127.0.0.1','foo.local'])assert.equal(isPrivateHost(h),true,h);
  for(const h of ['example.com','8.8.8.8','172.32.0.1','2606:4700::1111'])assert.equal(isPrivateHost(h),false,h);
});
