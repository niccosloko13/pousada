export type ImportRow = {
  line: number;
  room: string;
  checkin: string;
  checkout: string;
  guest: string;
  phone: string;
  origin: string;
};

export type ParsedImport = {
  rows: ImportRow[];
  errors: Array<{line:number;message:string}>;
};

function toDate(value:string) {
  const input=value.trim();
  const brazil=input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso=brazil ? `${brazil[3]}-${brazil[2]}-${brazil[1]}` : input;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
  const [year,month,day]=iso.split("-").map(Number);
  const date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  return iso;
}

export function parseReservationImport(text:string):ParsedImport{
 const rows:ImportRow[]=[];
 const errors:ParsedImport["errors"]=[];
 if(text.length>100_000)return {rows:[],errors:[{line:0,message:"Arquivo muito grande"}]};
 const lines=text.split(/\r?\n/);
 if(lines.length>300)return {rows:[],errors:[{line:0,message:"Máximo de 300 linhas por conferência"}]};
 lines.forEach((raw,index)=>{
   const line=index+1;
   if(!raw.trim()||raw.trim().startsWith("#"))return;
   const delimiter=raw.includes("|")?"|":";";
   const parts=raw.split(delimiter).map(v=>v.trim());
   if(parts.length!==6){errors.push({line,message:"Use 6 colunas: quarto | entrada | saída | hóspede | telefone | origem"});return;}
   const [room,rawIn,rawOut,guest,phone,origin]=parts;
   const checkin=toDate(rawIn),checkout=toDate(rawOut);
   if(!room||!guest||!phone||!origin||!checkin||!checkout){
     errors.push({line,message:"Há campos ausentes ou datas inválidas"});return;
   }
   if(checkout<=checkin){errors.push({line,message:"Saída precisa ser posterior à entrada"});return;}
   rows.push({line,room,checkin,checkout,guest,phone,origin});
 });
 return {rows,errors};
}

export function normalizedRoom(value:string){
 return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
}
