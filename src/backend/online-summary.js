export function onlineSummary({members=[],counts={},updatedAt=0,now=Date.now()}={}){
 if(!updatedAt||now-updatedAt>45000)return {total:null,updatedAt,status:'unavailable'};
 const ids=new Set(members.filter(p=>p.userId&&p.name).map(p=>p.userId));
 const total=Object.values(counts).filter(n=>Number.isSafeInteger(n)&&n>=0).reduce((a,b)=>a+b,0);
 return {total:Math.max(ids.size,total),updatedAt,status:'live'};
}
