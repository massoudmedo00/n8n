const fs=require('fs');
const wf=JSON.parse(fs.readFileSync(process.argv[2],'utf8')).workflow;
const nodes=wf.nodes, C=wf.connections;
const names=nodes.map(n=>n.name);
const out={}, inn={}, sub={}; names.forEach(n=>{out[n]=[];inn[n]=[];});
for(const [src,types] of Object.entries(C)) for(const [t,arr] of Object.entries(types)) (arr||[]).forEach((list,oi)=>(list||[]).forEach(c=>{
  if(t==='main'){out[src].push({to:c.node,oi});inn[c.node].push(src);} else {(sub[c.node]=sub[c.node]||[]).push(src);}
}));
const isSub=new Set(Object.values(sub).flat());
const main=names.filter(n=>!isSub.has(n)&&!nodes.find(x=>x.name===n).type.includes('stickyNote'));
// components
const comp={};let k=0;
for(const n of main){ if(comp[n]!==undefined) continue; const st=[n]; comp[n]=k; while(st.length){const x=st.pop(); for(const y of [...out[x].map(o=>o.to),...inn[x]]) if(comp[y]===undefined&&!isSub.has(y)){comp[y]=k;st.push(y);}} k++; }
const groups=[...Array(k)].map((_,i)=>main.filter(n=>comp[n]===i));
// order components: biggest first? keep trigger order: by min original y then x
const pos0=Object.fromEntries(nodes.map(n=>[n.name,n.position]));
groups.sort((a,b)=>b.length-a.length);
const P={}; let Y=0; const DX=280, DY=170;
for(const g of groups){
  const roots=g.filter(n=>inn[n].length===0); if(!roots.length) roots.push(g[0]);
  // DFS to find back edges
  const state={}, back=new Set();
  const dfs=(n)=>{state[n]=1; for(const o of out[n]){ if(state[o.to]===1) back.add(n+'>'+o.to); else if(!state[o.to]) dfs(o.to);} state[n]=2;};
  roots.forEach(r=>!state[r]&&dfs(r)); g.forEach(n=>!state[n]&&dfs(n));
  // longest path layering
  const L={}; const indeg={}; g.forEach(n=>indeg[n]=inn[n].filter(p=>!back.has(p+'>'+n)).length);
  const q=g.filter(n=>indeg[n]===0); q.forEach(n=>L[n]=0);
  while(q.length){const n=q.shift(); for(const o of out[n]){ if(back.has(n+'>'+o.to)) continue; L[o.to]=Math.max(L[o.to]||0,L[n]+1); if(--indeg[o.to]===0) q.push(o.to);} }
  // pull nodes right towards their children (compact): roots placed just before first child
  const maxL=Math.max(...g.map(n=>L[n]));
  const layers=[...Array(maxL+1)].map(()=>[]); g.forEach(n=>layers[L[n]].push(n));
  // ordering: barycenter by parent order and output index
  const ord={};
  layers.forEach((lay,i)=>{
    if(i===0){ lay.sort((a,b)=>pos0[a][1]-pos0[b][1]); }
    else lay.sort((a,b)=>{const bc=x=>{const ps=inn[x].filter(p=>L[p]<i); if(!ps.length) return 1e9; return ps.reduce((s,p)=>s+ord[p]+ (out[p].find(o=>o.to===x)||{oi:0}).oi*0.3,0)/ps.length;}; return bc(a)-bc(b);});
    lay.forEach((n,j)=>ord[n]=j);
  });
  const CH=layers.length>30?Math.ceil(layers.length/Math.ceil(layers.length/20)):1e9;
  for(let c0=0;c0<layers.length;c0+=CH){
    let h=0;
    layers.slice(c0,c0+CH).forEach((lay,ii)=>{ const i=ii;
      let y=Y; lay.forEach(n=>{P[n]=[i*DX,y]; const s=sub[n]||[]; s.forEach((sn,j)=>P[sn]=[i*DX+j*130-((s.length-1)*65)+(s.length>1?65:0),y+170]); y+=DY+(s.length?170:0);});
      h=Math.max(h,y-Y);
    });
    Y+=h+(CH<1e9?320:200);
  }
}
// unplaced (stickies etc) keep
const ops=nodes.filter(n=>P[n.name]).map(n=>({type:'setNodePosition',nodeName:n.name,position:P[n.name]}));
fs.writeFileSync(process.argv[3],JSON.stringify(ops));
console.log('groups',groups.map(g=>g.length).join(','),'ops',ops.length,'unplaced',nodes.filter(n=>!P[n.name]).map(n=>n.name));
console.log('width',Math.max(...Object.values(P).map(p=>p[0])),'height',Y);
