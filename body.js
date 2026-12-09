export function suggestGoals(m){
  const n=v=>v==null||v===''||!Number.isFinite(+v)?null:+v;
  const weight=n(m&&m.weight_kg),height=n(m&&m.height_cm),age=n(m&&m.age),fat=n(m&&m.fat_pct),activity=n(m&&m.activity)||1.2;
  let bmr=n(m&&m.bmr_kcal),method='medido';
  if(!(bmr>0)&&weight!=null&&fat!=null){bmr=370+21.6*weight*(1-fat/100);method='Katch-McArdle';}
  else if(!(bmr>0)&&weight!=null&&height!=null&&age!=null&&['h','m'].includes(m.sex)){bmr=10*weight+6.25*height-5*age+(m.sex==='h'?5:-161);method='Mifflin-St Jeor';}
  if(!(bmr>0))return null;
  const tdee=bmr*activity,lean=weight!=null&&fat!=null?weight*(1-fat/100):null;
  const protein=lean!=null?2.2*lean:weight!=null?1.8*weight:null;
  const round10=x=>Math.round(x/10)*10,round5=x=>Math.round(x/5)*5,p=protein==null?null:round5(protein);
  return {bmr,method,tdee,protein:p,missing:[],options:[
    {name:'Perder grasa',kcal:round10(tdee*.8),protein:p},
    {name:'Mantener',kcal:round10(tdee),protein:p},
    {name:'Ganar músculo',kcal:round10(tdee*1.1),protein:p}
  ]};
}

export function avgReadings(list){
  const values=(Array.isArray(list)?list:[]).filter(v=>v!=null&&v!==''&&Number.isFinite(Number(v))).map(Number);
  if(!values.length)return {value:null,needThird:false};
  let value;
  const needThird=values.length===2&&Math.abs(values[0]-values[1])>1;
  if(values.length>=3){const sorted=values.slice(0,3).sort((a,b)=>a-b);value=sorted[1];}
  else value=values.reduce((a,b)=>a+b,0)/values.length;
  return {value:Math.round((value+Number.EPSILON)*10)/10,needThird};
}

export function tapeIndices(m={}){
  const n=k=>m[k]==null||m[k]===''||!Number.isFinite(+m[k])?null:+m[k];
  const weight=n('weight_kg'),height=n('height_cm'),neck=n('neck_cm'),waist=n('waist_cm'),hip=n('hip_cm'),sex=m.sex;
  const out={},add=(key,value,label,level)=>out[key]={value:value==null?null:Math.round(value*100)/100,label,level};
  const bmi=weight&&height?weight/((height/100)**2):null;
  add('bmi',bmi==null?null:Math.round(bmi*10)/10,bmi==null?null:bmi<18.5?'Bajo peso':bmi<25?'Normal':bmi<30?'Sobrepeso':'Obesidad',bmi!=null&&bmi>=25?'warn':'ok');
  const whtr=waist&&height?waist/height:null;
  add('whtr',whtr==null?null:Math.round(whtr*100)/100,whtr==null?null:whtr<.5?'Saludable':whtr<.6?'Riesgo aumentado':'Riesgo alto',whtr!=null&&whtr>=.5?'warn':'ok');
  const whr=waist&&hip?waist/hip:null,riskCut=sex==='h'?.9:sex==='m'?.85:null;
  add('whr',whr==null?null:Math.round(whr*100)/100,whr==null?null:riskCut==null?'Sin sexo':whr>=riskCut?'Riesgo':'Sin riesgo',whr!=null&&riskCut!=null&&whr>=riskCut?'warn':'ok');
  let waistRisk=null,wl='bajo';
  if(waist!=null&&sex==='h'){wl=waist>=102?'alto':waist>=94?'aumentado':'bajo';waistRisk=wl;}
  if(waist!=null&&sex==='m'){wl=waist>=88?'alto':waist>=80?'aumentado':'bajo';waistRisk=wl;}
  add('waistRisk',waistRisk==null?null:waist,waistRisk==null?null:'Riesgo '+waistRisk,wl==='bajo'?'ok':'warn');
  let navy=null;
  if(height>0&&waist>0&&neck>0&&sex==='h'&&waist-neck>0)navy=495/(1.0324-.19077*Math.log10(waist-neck)+.15456*Math.log10(height))-450;
  if(height>0&&waist>0&&neck>0&&hip>0&&sex==='m'&&waist+hip-neck>0)navy=495/(1.29579-.35004*Math.log10(waist+hip-neck)+.221*Math.log10(height))-450;
  add('navyFat',navy==null?null:Math.round(navy*10)/10,null,'ok');
  const rfm=height>0&&waist>0&&['h','m'].includes(sex)?(sex==='h'?64:76)-20*(height/waist):null;
  add('rfm',rfm==null?null:Math.round(rfm*10)/10,null,'ok');
  return out;
}
