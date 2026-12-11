// Ingredientes que se guardan congelados y hay que sacar la víspera.
export const FROZEN={pollo:'Pollo',carne:'Carne picada'};
const SLOTS=['comida','cena'];

// days: [[idxComida, idxCena], ...] (null = sin plato); recipes: [{n, req:[ids]}]
// skip(d, s): true si ese hueco no se cocina (sobras). Devuelve {dia: ['Pollo para X (comida)', ...]}.
export function thawPlan(days,recipes,skip=()=>false){
  const out={};
  (days||[]).forEach((row,d)=>(row||[]).forEach((i,s)=>{
    const r=i==null?null:recipes[i];if(!r||skip(d,s))return;
    (r.req||[]).forEach(x=>{if(FROZEN[x])(out[d]=out[d]||[]).push(FROZEN[x]+' para '+r.n+' ('+SLOTS[s]+')');});
  }));
  return out;
}
