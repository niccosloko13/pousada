"use client";
import { useEffect,useState } from "react";

type Row = {line:number;room:string;guest:string;checkin:string;checkout:string;status:"available"|"conflict"|"unknown_room";message:string};
type Report = {ok:boolean;checked:number;conflicts:number;unknownRooms:number;errors:Array<{line:number;message:string}>;report:Row[];imported:boolean};

export default function ReconciliacaoPage(){
 const [text,setText]=useState("");
 const [csrf,setCsrf]=useState("");
 const [report,setReport]=useState<Report|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{fetch("/api/admin/auth/csrf",{cache:"no-store"}).then(x=>x.json()).then(x=>setCsrf(x.csrfToken??"")).catch(()=>setError("Falha ao obter proteção do formulário"));},[]);
 async function verify(){
  setBusy(true);setError("");setReport(null);
  try{
   const resp=await fetch("/api/admin/reconcile/preview",{method:"POST",headers:{"content-type":"application/json","x-admin-csrf":csrf},body:JSON.stringify({content:text})});
   const json=await resp.json();
   if(!resp.ok)throw new Error(json.error??"Falha na conferência");
   setReport(json);
  }catch(e){setError(e instanceof Error?e.message:"Falha de conexão");}
  finally{setBusy(false);}
 }
 return <div className="space-y-4">
  <div className="rounded-2xl bg-slate-950 p-5 text-white"><p className="text-xs font-bold uppercase tracking-widest text-cyan-300">Importação segura</p><h1 className="mt-1 text-2xl font-black">Conciliação de reservas</h1><p className="mt-1 text-sm text-slate-300">Confira as reservas de WhatsApp, recepção e canais externos antes de cadastrar. Nenhuma prévia altera o banco.</p></div>
  <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
   <p className="text-sm font-semibold text-slate-800">Formato de cada linha</p>
   <code className="block overflow-x-auto rounded-xl bg-slate-100 p-3 text-xs text-slate-700">Apartamento 01 | 28/12/2026 | 02/01/2027 | Nome do hóspede | Telefone | WhatsApp</code>
   <textarea rows={9} value={text} onChange={e=>setText(e.target.value)} className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs" placeholder="Cole uma reserva por linha" />
   <button disabled={!csrf||busy||!text.trim()} onClick={verify} className="min-h-12 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50">{busy?"Conferindo...":"Conferir duplicidades e disponibilidade"}</button>
   <p className="text-xs text-amber-900">Prévia não importa automaticamente, não confirma reservas e não substitui a verificação da agenda real do Booking.com ou WhatsApp.</p>
   {error?<p className="text-sm font-semibold text-rose-800">{error}</p>:null}
  </section>
  {report?<section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
   <h2 className="text-lg font-bold">Resultado da conferência</h2>
   <p className="text-sm">{report.checked} linhas analisadas · {report.conflicts} conflitos · {report.unknownRooms} acomodações não encontradas</p>
   {report.errors.map(x=><p key={x.line} className="rounded-lg bg-rose-50 p-2 text-sm text-rose-900">Linha {x.line}: {x.message}</p>)}
   {report.report.map(x=><article key={x.line} className="rounded-xl border border-slate-200 p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold">{x.room} · {x.guest}</p><span className={`rounded-full px-3 py-1 text-xs font-bold ${x.status==="available"?"bg-amber-100 text-amber-900":"bg-rose-100 text-rose-900"}`}>{x.status==="available"?"Sem conflito conhecido":"Requer revisão"}</span></div>
    <p className="mt-1 text-xs text-slate-600">{x.checkin} → {x.checkout}</p>
    <p className="mt-1 text-xs">{x.message}</p>
   </article>)}
   <p className="rounded-xl bg-slate-100 p-3 text-xs text-slate-700">Etapa de validação. Cadastro real das reservas só após conferir nomes, quartos, datas e origens com a documentação recebida.</p>
  </section>:null}
 </div>;
}
