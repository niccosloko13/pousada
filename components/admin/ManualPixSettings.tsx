"use client";

import { useEffect, useState } from "react";
import { type ManualPixConfig } from "@/lib/pix/manualConfig";

const empty:ManualPixConfig={mode:"disabled",key:"",keyType:"random",recipient:"",city:"",copyPaste:"",updatedAt:""};

export function ManualPixSettings() {
 const [config,setConfig]=useState<ManualPixConfig>(empty);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [csrf,setCsrf]=useState("");
 const [feedback,setFeedback]=useState("");

 useEffect(()=>{
  Promise.all([
   fetch("/api/admin/pix-config",{cache:"no-store"}).then(r=>r.json()),
   fetch("/api/admin/auth/csrf",{cache:"no-store"}).then(r=>r.json()),
  ]).then(([pix,sec])=>{
   if(pix.ok)setConfig(pix.config);
   if(sec.csrfToken)setCsrf(sec.csrfToken);
  }).catch(()=>setFeedback("Falha ao carregar configuração Pix")).finally(()=>setLoading(false));
 },[]);

 async function save(){
  if(!csrf)return setFeedback("Atualize a página para renovar o token de segurança.");
  setSaving(true);setFeedback("");
  try{
   const r=await fetch("/api/admin/pix-config",{
    method:"POST",
    headers:{"content-type":"application/json","x-admin-csrf":csrf},
    body:JSON.stringify(config),
   });
   const body=await r.json();
   if(!r.ok)throw new Error(body.error==="INVALID_PIX_CONFIGURATION"?"Chave ou código Pix inválido":"Falha ao salvar");
   setConfig(body.config);
   setFeedback("Configuração Pix salva e registrada no histórico administrativo");
  }catch(e){setFeedback(e instanceof Error?e.message:"Falha de conexão");}
  finally{setSaving(false);}
 }

 if(loading)return <p className="rounded-2xl bg-white p-5 text-sm">Carregando Pix...</p>;
 return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
  <div>
   <h2 className="text-xl font-black text-slate-900">Pix da pousada</h2>
   <p className="mt-1 text-sm text-slate-600">Configure a chave Pix ou um código Copia e Cola válido. O checkout Mercado Pago permanece independente e não será alterado automaticamente.</p>
  </div>
  <label className="block space-y-1 text-sm font-bold text-slate-700">Método cadastrado
   <select className="h-12 w-full rounded-xl border border-slate-300 px-3" value={config.mode} onChange={e=>setConfig(x=>({...x,mode:e.target.value as ManualPixConfig["mode"]}))}>
    <option value="disabled">Não utilizar Pix manual</option><option value="key">Chave Pix</option><option value="copy_paste">Pix Copia e Cola</option>
   </select>
  </label>
  {config.mode==="key" ? <div className="grid gap-3 sm:grid-cols-2">
   <label className="space-y-1 text-sm font-semibold">Tipo de chave<select className="h-11 w-full rounded-xl border border-slate-300 px-3" value={config.keyType} onChange={e=>setConfig(x=>({...x,keyType:e.target.value as ManualPixConfig["keyType"]}))}><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="phone">Telefone</option><option value="email">E-mail</option><option value="random">Aleatória</option></select></label>
   <label className="space-y-1 text-sm font-semibold">Chave Pix<input className="h-11 w-full rounded-xl border border-slate-300 px-3" value={config.key} onChange={e=>setConfig(x=>({...x,key:e.target.value}))} /></label>
   <label className="space-y-1 text-sm font-semibold">Nome do beneficiário<input maxLength={25} className="h-11 w-full rounded-xl border border-slate-300 px-3" value={config.recipient} onChange={e=>setConfig(x=>({...x,recipient:e.target.value}))} /></label>
   <label className="space-y-1 text-sm font-semibold">Cidade<input maxLength={15} className="h-11 w-full rounded-xl border border-slate-300 px-3" value={config.city} onChange={e=>setConfig(x=>({...x,city:e.target.value}))} /></label>
  </div>:null}
  {config.mode==="copy_paste" ? <label className="block space-y-1 text-sm font-semibold">Código Pix Copia e Cola<textarea rows={4} maxLength={512} className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs" value={config.copyPaste} onChange={e=>setConfig(x=>({...x,copyPaste:e.target.value}))} /><span className="text-xs font-normal text-slate-500">Validação do formato BR Code e checksum CRC16 antes de salvar</span></label>:null}
  <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Atenção: Pix manual não comprova recebimento. A reserva só deve ser marcada como paga após conciliação financeira. O QR Code atual do checkout permanece preservado.</p>
  {feedback?<p role="status" className="text-sm font-semibold text-slate-800">{feedback}</p>:null}
  <button type="button" disabled={saving||!csrf} onClick={save} className="h-12 rounded-xl bg-slate-900 px-5 text-sm font-extrabold text-white disabled:opacity-50">{saving?"Salvando...":"Salvar configuração Pix"}</button>
 </section>;
}
