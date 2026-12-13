'use strict';
// Synthetic identifiers and display labels; no tenant, API, policy or capability claims.
const names=['Psycle','JAB Boxing','Homerun','Barry’s UK','Aarmy','1Rebel','KARVE','Heartcore','SoulCycle','Nobu Pilates','Frame','BLOK','The Method','Victus Soul','ROWBOTS','KOBOX','Boom Cycle','Barrecore'];
module.exports=names.map((name,i)=>({id:`fixture-${String(i).padStart(2,'0')}`,name}));
