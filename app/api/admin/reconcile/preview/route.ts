import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { prisma } from "@/lib/prisma";
import { parseReservationImport, normalizedRoom } from "@/lib/reservations/importPreview";

export const runtime="nodejs";

export async function POST(request:Request){
 const session=await getAdminSession();
 if(!session||session.mustChangePassword)return NextResponse.json({ok:false,error:"UNAUTHORIZED"},{status:401});
 if(!(await validateAdminCsrf(request)))return NextResponse.json({ok:false,error:"CSRF_INVALID"},{status:403});
 let raw="";
 try{raw=String((await request.json()).content??"");}catch{return NextResponse.json({ok:false,error:"INVALID_BODY"},{status:400});}
 const parsed=parseReservationImport(raw);
 const rooms=await prisma.room.findMany({select:{id:true,name:true,slug:true,capacity:true,isActive:true}});
 const report=[] as Array<{line:number;room:string;guest:string;checkin:string;checkout:string;status:"available"|"conflict"|"unknown_room";message:string}>;
 const staged=new Map<string,Array<{checkin:string;checkout:string}>>();
 for(const row of parsed.rows){
  const matches=rooms.filter(r=>normalizedRoom(r.name)===normalizedRoom(row.room)||normalizedRoom(r.slug)===normalizedRoom(row.room));
  if(matches.length!==1){
   report.push({line:row.line,room:row.room,guest:row.guest,checkin:row.checkin,checkout:row.checkout,status:"unknown_room",message:"Acomodação não identificada de forma única"});
   continue;
  }
  const room=matches[0];
  const checkinAt=new Date(row.checkin+"T13:00:00-03:00"),checkoutAt=new Date(row.checkout+"T15:00:00-03:00");
  const overlaps=await prisma.reservation.findFirst({
   where:{
    roomId:room.id,
    status:{in:["PENDING_PAYMENT","CONFIRMED","CHECKED_IN"]},
    checkinAt:{lt:checkoutAt},checkoutAt:{gt:checkinAt},
    OR:[{status:{in:["CONFIRMED","CHECKED_IN"]}},{expiresAt:null},{expiresAt:{gt:new Date()}}],
   },
   select:{code:true},
  });
  const blocked=await prisma.blockedDate.findFirst({
   where:{roomId:room.id,startDate:{lt:checkoutAt},endDate:{gt:checkinAt}},select:{id:true},
  });
  const internal=(staged.get(room.id)??[]).some(r=>r.checkin<row.checkout&&r.checkout>row.checkin);
  staged.set(room.id,[...(staged.get(room.id)??[]),{checkin:row.checkin,checkout:row.checkout}]);
  const conflict=Boolean(overlaps||blocked||internal);
  report.push({
    line:row.line,room:room.name,guest:row.guest,checkin:row.checkin,checkout:row.checkout,
    status:conflict?"conflict":"available",
    message:conflict?"Conflito com reserva, bloqueio ou outra linha do arquivo":!room.isActive?"Acomodação inativa — conferir antes de cadastrar":"Sem conflito conhecido no banco (não confirma disponibilidade externa)",
  });
 }
 return NextResponse.json({
  ok:true,checked:report.length,
  conflicts:report.filter(x=>x.status==="conflict").length,
  unknownRooms:report.filter(x=>x.status==="unknown_room").length,
  errors:parsed.errors,
  report,
  imported:false,
 },{headers:{"Cache-Control":"no-store"}});
}
