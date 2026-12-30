"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { validateNicFile } from "@/lib/validation";
type Extracted={fullName:string;cnicNumber:string;dateOfBirth:string;expiryDate:string;confidence:number};
export default function VerifyNicPage(){
  const [front,setFront]=useState<File|null>(null); const [back,setBack]=useState<File|null>(null);
  const [paths,setPaths]=useState<{frontPath:string;backPath:string}|null>(null);
  const [extractionId,setExtractionId]=useState<string|null>(null);
  const [form,setForm]=useState<Extracted>({fullName:"",cnicNumber:"",dateOfBirth:"",expiryDate:"",confidence:0});
  const [msg,setMsg]=useState(""); const [busy,setBusy]=useState(false);
  async function uploadAndExtract(){
    if(!front||!back){setMsg("Upload both front and back of your CNIC.");return;}
    const err=validateNicFile(front)||validateNicFile(back); if(err){setMsg(err);return;}
    if(!isSupabaseConfigured){setMsg("Supabase not configured yet — see README. No image was uploaded.");return;}
    setBusy(true); setMsg("");
    try{
      const supabase=createClient();
      const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Please login first");
      const stamp=Date.now();
      const frontPath=`${user.id}/${stamp}-front`; const backPath=`${user.id}/${stamp}-back`;
      for(const [file,path] of [[front,frontPath],[back,backPath]] as const){
        const {error}=await supabase.storage.from("nic-documents").upload(path,file,{contentType:file.type,upsert:false});
        if(error) throw error;
      }
      setPaths({frontPath,backPath});
      const res=await fetch("/api/nic/extract",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({frontPath,backPath})});
      const data=await res.json(); if(!res.ok) throw new Error(data.error??"Extraction failed");
      setForm(data.extracted); setExtractionId(data.extractionId??null);
      setMsg(data.extracted.confidence>0?"AI read your CNIC. Please confirm or correct every field below.":"AI could not read it confidently. Enter details manually — an admin will review your images.");
    }catch(e){setMsg(e instanceof Error?e.message:"Something went wrong");} finally{setBusy(false);}
  }
  async function submit(e:React.FormEvent){
    e.preventDefault(); if(!paths){setMsg("Upload images first.");return;}
    setBusy(true);
    try{
      const res=await fetch("/api/nic/submit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fullName:form.fullName,cnicNumber:form.cnicNumber,dateOfBirth:form.dateOfBirth,expiryDate:form.expiryDate,...paths,...(extractionId?{extractionId}:{})})});
      const data=await res.json(); if(!res.ok) throw new Error(data.error??"Submit failed");
      setMsg(data.status==="verified"?"NIC verified. You can now book and list as a vendor.":"Submitted for admin review. We will update your status after checking.");
    }catch(e){setMsg(e instanceof Error?e.message:"Something went wrong");} finally{setBusy(false);}
  }
  return <div className="mx-auto max-w-2xl space-y-5">
    <h1 className="text-3xl font-extrabold">Verify your NIC</h1>
    <div className="card space-y-3 text-sm">
      <p><strong>Why?</strong> Every booking and vendor listing is NIC-verified, so families and vendors can trust each other.</p>
      <p><strong>Privacy:</strong> Images go to a private encrypted bucket only — never public, never in the database as image data. Images are deleted after verification + a short retention window. Your CNIC number is stored encrypted and shown masked.</p>
    </div>
    <div className="card space-y-4">
      <label className="block text-sm font-semibold">CNIC front image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFront(e.target.files?.[0]??null)}/></label>
      <label className="block text-sm font-semibold">CNIC back image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setBack(e.target.files?.[0]??null)}/></label>
      <button className="btn w-full" disabled={busy} onClick={uploadAndExtract}>{busy?"Working…":"Upload securely & read with AI"}</button>
    </div>
    <form onSubmit={submit} className="card space-y-3">
      <h2 className="font-extrabold">Confirm your details</h2>
      <input required placeholder="Full name as on CNIC" value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})}/>
      <input required placeholder="CNIC number (13 digits)" inputMode="numeric" value={form.cnicNumber} onChange={e=>setForm({...form,cnicNumber:e.target.value})}/>
      <label className="block text-sm font-semibold">Date of birth<input required type="date" value={form.dateOfBirth} onChange={e=>setForm({...form,dateOfBirth:e.target.value})}/></label>
      <label className="block text-sm font-semibold">CNIC expiry date<input required type="date" value={form.expiryDate} onChange={e=>setForm({...form,expiryDate:e.target.value})}/></label>
      <button className="btn w-full" disabled={busy||!paths}>Confirm & submit for verification</button>
    </form>
    {msg&&<p className="card text-sm font-semibold">{msg}</p>}
  </div>;
}
