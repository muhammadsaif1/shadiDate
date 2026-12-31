"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { validateNicFile } from "@/lib/validation";
import { useLang } from "@/components/LanguageProvider";
import { mapApiError } from "@/lib/i18n";
type Extracted={fullName:string;cnicNumber:string;dateOfBirth:string;expiryDate:string;confidence:number};
export default function VerifyNicPage(){
  const {t,lang}=useLang();
  const [front,setFront]=useState<File|null>(null); const [back,setBack]=useState<File|null>(null);
  const [paths,setPaths]=useState<{frontPath:string;backPath:string}|null>(null);
  const [extractionId,setExtractionId]=useState<string|null>(null);
  const [form,setForm]=useState<Extracted>({fullName:"",cnicNumber:"",dateOfBirth:"",expiryDate:"",confidence:0});
  const [msg,setMsg]=useState(""); const [busy,setBusy]=useState(false);
  async function uploadAndExtract(){
    if(!front||!back){setMsg(t("uploadBoth"));return;}
    const err=validateNicFile(front)||validateNicFile(back); if(err){setMsg(mapApiError(lang,err));return;}
    if(!isSupabaseConfigured){setMsg(t("notConfiguredNic"));return;}
    setBusy(true); setMsg("");
    try{
      const supabase=createClient();
      const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error(t("loginFirst"));
      const stamp=Date.now();
      const frontPath=`${user.id}/${stamp}-front`; const backPath=`${user.id}/${stamp}-back`;
      for(const [file,path] of [[front,frontPath],[back,backPath]] as const){
        const {error}=await supabase.storage.from("nic-documents").upload(path,file,{contentType:file.type,upsert:false});
        if(error) throw error;
      }
      setPaths({frontPath,backPath});
      const res=await fetch("/api/nic/extract",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({frontPath,backPath})});
      const data=await res.json(); if(!res.ok) throw new Error(data.error?mapApiError(lang,data.error):t("extractionFailed"));
      setForm(data.extracted); setExtractionId(data.extractionId??null);
      setMsg(data.extracted.confidence>0?t("aiReadConfirm"):t("aiManualReview"));
    }catch(e){setMsg(e instanceof Error?mapApiError(lang,e.message):t("somethingWrong"));} finally{setBusy(false);}
  }
  async function submit(e:React.FormEvent){
    e.preventDefault(); if(!paths){setMsg(t("uploadFirst"));return;}
    setBusy(true);
    try{
      const res=await fetch("/api/nic/submit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fullName:form.fullName,cnicNumber:form.cnicNumber,dateOfBirth:form.dateOfBirth,expiryDate:form.expiryDate,...paths,...(extractionId?{extractionId}:{})})});
      const data=await res.json(); if(!res.ok) throw new Error(data.error?mapApiError(lang,data.error):t("submitFailed"));
      setMsg(data.status==="verified"?t("nicVerifiedMsg"):t("nicSubmittedMsg"));
    }catch(e){setMsg(e instanceof Error?mapApiError(lang,e.message):t("somethingWrong"));} finally{setBusy(false);}
  }
  return <div className="mx-auto max-w-2xl space-y-5">
    <h1 className="text-3xl font-extrabold">{t("verifyNicTitle")}</h1>
    <div className="card space-y-3 text-sm">
      <p><strong>{t("why")}</strong> {t("whyBody")}</p>
      <p><strong>{t("privacy")}</strong> {t("privacyBody")}</p>
    </div>
    <div className="card space-y-4">
      <label className="block text-sm font-semibold">{t("cnicFront")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFront(e.target.files?.[0]??null)}/></label>
      <label className="block text-sm font-semibold">{t("cnicBack")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setBack(e.target.files?.[0]??null)}/></label>
      <button className="btn w-full" disabled={busy} onClick={uploadAndExtract}>{busy?t("working"):t("uploadReadAi")}</button>
    </div>
    <form onSubmit={submit} className="card space-y-3">
      <h2 className="font-extrabold">{t("confirmDetails")}</h2>
      <input required placeholder={t("fullNameCnicPh")} value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})}/>
      <input required placeholder={t("cnicNumberPh")} inputMode="numeric" value={form.cnicNumber} onChange={e=>setForm({...form,cnicNumber:e.target.value})}/>
      <label className="block text-sm font-semibold">{t("dateOfBirth")}<input required type="date" value={form.dateOfBirth} onChange={e=>setForm({...form,dateOfBirth:e.target.value})}/></label>
      <label className="block text-sm font-semibold">{t("cnicExpiry")}<input required type="date" value={form.expiryDate} onChange={e=>setForm({...form,expiryDate:e.target.value})}/></label>
      <button className="btn w-full" disabled={busy||!paths}>{t("confirmSubmit")}</button>
    </form>
    {msg&&<p className="card text-sm font-semibold">{msg}</p>}
  </div>;
}
