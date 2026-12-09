// Desayunos: alimentos con macros aproximados por unidad y utilidades puras
export const BF_GROUPS=[['Pan','🍞'],['Bebida','☕'],['Para las tostadas','🧈'],['Otros','🥣']];
// [id, nombre, unidad, grupo, kcal, proteína, hidratos, grasas]
export const BF_ITEMS=[
 ['tostada','Tostada','rebanada',0,80,3,15,1],
 ['cafe','Café solo','taza',1,2,0,0,0],
 ['cafeleche','Café con leche','taza',1,90,6,9,3],
 ['leche','Vaso de leche','vaso',1,95,6,9,3],
 ['colacao','Colacao con leche','vaso',1,150,7,24,3],
 ['te','Té o infusión','taza',1,0,0,0,0],
 ['aove','Aceite de oliva','cucharada',2,90,0,0,10],
 ['tomate','Tomate triturado','cucharada',2,10,0,2,0],
 ['serrano','Jamón serrano','loncha',2,50,6,0,3],
 ['york','Jamón york o pavo','loncha',2,20,3,0,1],
 ['queso','Queso','loncha',2,70,5,0,5],
 ['mantequilla','Mantequilla','porción',2,75,0,0,8],
 ['mermelada','Mermelada','cucharada',2,50,0,12,0],
 ['cacao','Crema de cacao','cucharada',2,80,1,9,5],
 ['aguacate','Aguacate','cuarto',2,80,1,4,7],
 ['huevo','Huevo','unidad',3,78,6,0,5],
 ['fruta','Fruta','pieza',3,70,1,17,0],
 ['cereales','Cereales','cuenco',3,150,3,30,2],
 ['yogur','Yogur natural','unidad',3,60,4,5,3]
];
const BM=Object.fromEntries(BF_ITEMS.map(x=>[x[0],x]));
// items: {id: cantidad} → solo ids conocidos y cantidades 0.5-10
export function cleanItems(items){
  const out={};
  if(!items||typeof items!=='object'||Array.isArray(items))return out;
  for(const [k,v] of Object.entries(items)){const n=+v;if(BM[k]&&isFinite(n)&&n>0)out[k]=Math.min(10,Math.round(n*2)/2);}
  return out;
}
export function bfTotals(items){
  const t={kcal:0,protein:0,carbs:0,fat:0};
  for(const [k,n] of Object.entries(cleanItems(items))){const x=BM[k];t.kcal+=x[4]*n;t.protein+=x[5]*n;t.carbs+=x[6]*n;t.fat+=x[7]*n;}
  return {kcal:Math.round(t.kcal),protein:Math.round(t.protein),carbs:Math.round(t.carbs),fat:Math.round(t.fat)};
}
const fmt=n=>String(n).replace('.',',');
// Nombre para el registro (máx. 80 caracteres, límite de meal_log.name)
export function bfName(items){
  const parts=Object.entries(cleanItems(items)).map(([k,n])=>(n!==1?fmt(n)+' ':'')+BM[k][1].toLowerCase());
  let s='Desayuno: '+parts.join(', ');
  if(s.length>80)s=s.slice(0,79)+'…';
  return s;
}
export const bfEmpty=items=>Object.keys(cleanItems(items)).length===0;
