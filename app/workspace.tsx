"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardCheck, Compass, ExternalLink, FileText, FlaskConical, Globe2, Inbox, LayoutDashboard, ListFilter, MapPin, Plus, Search, Send, ShieldCheck, Upload, UsersRound, X } from "lucide-react";
import { buyerTypes, defaultTarget, leadStatus, personalize, readyContact, type Contact, type Lead, type Mode, type Target, type Template, type Snapshot } from "@/lib/model";

const nav = { Overview: LayoutDashboard, Discover: Compass, Leads: UsersRound, Outreach: Send };
type View = keyof typeof nav;
export function isView(value?: string): value is View { return !!value && Object.hasOwn(nav,value); }
type Run = <T = unknown>(action: string, fields?: object) => Promise<T>;
const pageSize = 7;
const date = (value: string) => new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZone:"UTC",timeZoneName:"short"}).format(new Date(value));
function readFile(file: File): Promise<string> {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

export function Workspace({ initial, initialMode, initialView, gmailNotice, publicDemo }: { publicDemo: boolean; initial: Snapshot; initialMode: Mode; initialView: View; gmailNotice: string }) {
  const [data,setData] = useState(initial);
  const [mode,setMode] = useState(initialMode);
  const [view,setView] = useState(initialView);
  const [target,setTarget] = useState<Target>(defaultTarget);
  const [selected,setSelected] = useState<string[]>([]);
  const [notice,setNotice] = useState(gmailNotice === "connected" ? "Gmail connected." : "");
  const [error,setError] = useState(gmailNotice && gmailNotice !== "connected" ? gmailNotice : "");
  const [busy,setBusy] = useState(false);
  const [edit,setEdit] = useState<Lead | "new" | null>(null);
  const [help,setHelp] = useState(false);
  const [status,setStatus] = useState("");
  const [filterTarget,setFilterTarget] = useState(false);
  const [historyFirst,setHistoryFirst] = useState(false);
  const active = useRef(mode);
  const csvInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (publicDemo) void import("@/lib/browser-demo").then(module => module.loadDemo()).then(setData)
      .catch(error => setError(error.message));
  }, [publicDemo]);
  const scroll = () => window.scrollTo(0,0);
  function path(next: View, nextMode = mode) { return next === "Overview" && nextMode === "demo" ? "/" : "/?" + new URLSearchParams({view:next,mode:nextMode}); }
  async function switchMode(next: Mode, screen: View, push = true) {
    if (next === active.current) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/workspace?mode="+next);
      if (!response.ok) throw new Error("Could not load the workspace.");
      const snapshot: Snapshot = await response.json();
      active.current = next;
      setData(snapshot); setMode(next); setView(screen); setSelected([]); setEdit(null); setStatus(""); setFilterTarget(false); setHistoryFirst(false); setTarget(defaultTarget);
      if (push) window.history.pushState(null,"",path(screen,next));
      scroll();
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const change = () => {
      const params = new URLSearchParams(location.search);
      const value = params.get("view") || "";
      const screen = isView(value) ? value : "Overview";
      const nextMode = !publicDemo && params.get("mode") === "live" ? "live" : "demo";
      if (active.current !== nextMode) void switchMode(nextMode, screen, false);
      else { setView(screen); setStatus(""); setHistoryFirst(false); }
    };
    window.addEventListener("popstate",change);
    return () => window.removeEventListener("popstate",change);
  // The listener reads current URL and the active mode ref.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function go(next: View, filter = "", history = false) {
    setView(next); setStatus(filter); setHistoryFirst(history); setFilterTarget(false);
    if (next !== view) window.history.pushState(null,"",path(next));
    scroll();
  }
  const run: Run = async (action,fields) => {
    setBusy(true); setError(""); setNotice("");
    try {
      if (publicDemo) {
        const module = await import("@/lib/browser-demo");
        const update = await module.runDemo(action, {...fields});
        setData(update);
        return update.result as never;
      }
      const response = await fetch("/api/workspace", {
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...fields,mode,action})
      });
      const update = await response.json();
      if (!response.ok) throw new Error(update.error || "The request failed.");
      if (active.current === mode) setData(update);
      return update.result;
    } catch (error) {
      setError(error instanceof Error ? error.message : "The request failed.");
      throw error;
    } finally { setBusy(false); }
  };
  const states = data.leads.map(lead => leadStatus(lead,data.suppression,data.history));
  const ready = states.filter(s => s === "Ready").length;
  const needs = states.filter(s => s === "Needs review").length;
  const sent = data.history.filter(h => h.result === (mode === "demo" ? "Simulated" : "Sent")).length;
  const failures = data.history.filter(h => ["Failed","Uncertain"].includes(h.result)).length;
  const locationText = [target.city,target.region,target.country].filter(Boolean).join(", ");
  const title = { Overview:"Buyer pipeline", Discover:"Discover buyers", Leads:"Buyer leads", Outreach:"Outreach" }[view];
  async function importCsv(file?: File) {
    if (!file) return;
    try {
      if (file.size > 1_000_000) { setError("Choose a CSV smaller than 1 MB."); return; }
      const result = await run<{imported:number;merged:number}>("import",{csv:await file.text()});
      setNotice(`${result.imported} added · ${result.merged} merged from CSV.`);
    } catch { /* The workspace displays the error. */ }
  }
  return <div className="shell">
    <header className="site-header">
      <div className="topbar">
        <a className="brand" href={path("Overview")} onClick={e => { e.preventDefault();go("Overview"); }}>
          <span className="brand-mark"><Globe2 size={22}/></span>Trade Desk
        </a>
        <nav aria-label="Workspace">
          {(Object.keys(nav) as View[]).map(item => {
            const Icon = nav[item];
            return <a key={item} href={path(item)} aria-current={view === item ? "page" : undefined}
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                go(item);
              }}><Icon size={17}/>{item}</a>;
          })}
        </nav>
        <div className="mode-controls">
          {publicDemo ? <button className="mode-picker" onClick={() => setHelp(true)}>
            <FlaskConical size={16}/> Demo mode <CircleHelp size={15}/>
          </button> : <>
            <label className="mode-picker"><FlaskConical size={16}/>
              <select aria-label="Workspace mode" value={mode} disabled={busy} onChange={e => void switchMode(e.target.value as Mode,view)}>
                <option value="demo">Demo mode</option><option value="live">Live mode</option>
              </select><ChevronDown size={15}/>
            </label>
            {mode==="demo" && <button className="row-link" aria-label="Workflow guide" onClick={() => setHelp(true)}><CircleHelp size={19}/></button>}
          </>}
        </div>
      </div>
    </header>
      <main className="main">
        <section className="page-header">
          <div>
            <h1>{title}</h1>
            {view === "Overview" && <button className="context" onClick={() => go("Discover")}>
              <MapPin size={16}/>{locationText}<span className="context-dot"/>{target.product}<ChevronRight size={15}/>
            </button>}
          </div>
          {(view === "Overview" || view === "Leads") && <div className="header-actions"><button className="button secondary" onClick={() => setEdit("new")}><Plus size={17}/> Add lead</button><button className="button primary" onClick={() => go("Discover")}><Search size={17}/> Discover buyers</button></div>}
        </section>
        {(notice || error) && <div role={error ? "alert" : "status"} className={"feedback "+(error ? "feedback-error" : "")}>{error || notice}<button aria-label="Dismiss message" onClick={() => {setError("");setNotice("");}}><X size={18}/></button></div>}
        {view === "Overview" && <section className="metrics" aria-label="Pipeline counts">
          <Metric icon={<UsersRound size={17}/>} label="Leads found" value={data.leads.length} prominent onClick={() => go("Leads")}/>
          <Metric icon={<ClipboardCheck size={17}/>} label="Needs review" value={needs} onClick={() => go("Leads","Needs review")}/>
          <Metric icon={<ShieldCheck size={17}/>} label="Ready to contact" value={ready} onClick={() => go("Leads","Ready")}/>
          <Metric icon={<Send size={17}/>} label={mode==="demo" ? "Simulated sends" : "Successful sends"} value={sent} onClick={() => go("Outreach","",true)}/>
          <Metric icon={<Activity size={17}/>} label="Failed or uncertain" value={failures} onClick={() => go("Outreach","",true)}/>
        </section>}
        {(view === "Overview" || view === "Leads") && <LeadTable key={mode+view+status+String(filterTarget)} data={data} selected={selected} setSelected={setSelected} status={status} mode={mode}
          open={setEdit} startOutreach={() => go("Outreach")} busy={busy} importCsv={() => csvInput.current?.click()} clearTarget={()=>setFilterTarget(false)} target={filterTarget ? target : null}/>}
        {view === "Discover" && <Discover key={mode} mode={mode} data={data} target={target} setTarget={setTarget} run={run} busy={busy} onLeads={() => { go("Leads");setFilterTarget(true); }}/>}
        {view === "Outreach" && <Outreach key={mode+String(historyFirst)} data={data} mode={mode} selected={selected} setSelected={setSelected} run={run} busy={busy} back={() => go("Leads","Ready")} setNotice={setNotice} setError={setError} historyFirst={historyFirst} publicDemo={publicDemo}/>}
        <input hidden ref={csvInput} aria-label="CSV file" type="file" accept=".csv,text/csv" onChange={e => { void importCsv(e.target.files?.[0]);e.target.value=""; }}/>
        {mode === "demo" && <p className="demo-note">Fictional buyers · Simulated outreach{publicDemo && " · Saved in this browser"}</p>}
      </main>
    {edit && <Modal title={edit === "new" ? "Add buyer lead" : edit.company} panel onClose={() => setEdit(null)}>
      <LeadEditor value={edit} mode={mode} target={target} run={run} busy={busy} onSave={note => {setEdit(null);setNotice(note);}}/>
    </Modal>}
    {help && <Modal title="Houston demo walkthrough" onClose={() => setHelp(false)}>
      <p>Fictional buyers and simulated sends.{publicDemo && " Changes are saved in this browser."}</p><ol className="walkthrough"><li>Run Discover for singing bowls in Houston, Texas to see the search queries and fictional matches.</li><li>Open a lead in the buyer table. Review its product evidence, contact checks, and business classification.</li><li>Select a ready lead, open Outreach, and add the sample PDF. Preview and confirm the simulated send.</li><li>Open send history to review the recipient, subject, timestamp, and result.</li></ol>
      <button className="button primary" onClick={() => {setHelp(false);go("Discover");}}>Go to Discover <ArrowRight size={16}/></button>
    </Modal>}
  </div>;
}

function Metric({ icon,label,value,prominent,onClick }: { icon: ReactNode; label: string; value: number; prominent?: boolean; onClick: () => void }) {
  return <button className={"metric "+(prominent ? "metric-main" : "")} onClick={onClick}>
    <span className="metric-label">{icon}{label}</span><strong>{value}</strong>
  </button>;
}

function Badge({ text }: { text: string }) {
  const color = ["Ready","Direct match","Sent","Simulated","Contacted","Mail records found","Demo address"].includes(text) ? "green" : ["Needs review","Related category","Uncertain","No MX records","DNS check unavailable"].includes(text) ? "amber" : ["Failed","Invalid syntax","Suppressed"].includes(text) ? "red" : "neutral";
  return <span className={"badge "+color}><span/>{text}</span>;
}

function exportCsv(rows: Lead[], data: Snapshot, mode: Mode) {
  const header = ["company","website","contact_name","email","phone","city","region","country","product","buyer_type","classification","validation","source","evidence","direct","outreach_status","workspace"];
  const quote = (value: unknown) => {
    let content = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(content)) content = "'" + content;
    return '"' + content.replaceAll('"','""') + '"';
  };
  const values = rows.flatMap(l => (l.contacts.length ? l.contacts : [null]).flatMap(c => (l.evidence.length ? l.evidence : [null]).map(e => [
    l.company,l.website,c?.name,c?.email,c?.phone,l.city,l.region,l.country,l.product,l.buyerType,l.classification,c?.validation,e?.url || c?.source,e?.note,!!e?.direct,leadStatus(l,data.suppression,data.history),mode
  ])));
  const blob = new Blob([[header,...values].map(row => row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");anchor.href=url;anchor.download=`buyer-leads-${mode}.csv`;anchor.click();setTimeout(() => URL.revokeObjectURL(url),1000);
}

function LeadTable({data,selected,setSelected,status,mode,open,startOutreach,busy,importCsv,target,clearTarget}: {
  data: Snapshot; selected:string[]; setSelected:(ids:string[])=>void; status:string; mode:Mode;
  open:(lead:Lead)=>void; startOutreach:()=>void; busy:boolean; importCsv:()=>void; clearTarget:()=>void; target:Target|null;
}) {
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState(status);
  const [type,setType] = useState("");
  const [match,setMatch] = useState("");
  const [showFilters,setShowFilters] = useState(Boolean(status));
  const filterCount = [filter,type,match].filter(Boolean).length;
  function clearFilters() {
    setFilter("");
    setType("");
    setMatch("");
    setPage(0);
  }
  const [order,setOrder] = useState(0);
  const [page,setPage] = useState(0);
  const q = query.trim().toLowerCase();
  const statusOf = (lead:Lead) => leadStatus(lead,data.suppression,data.history);
  const rows = data.leads.filter(lead =>
    (!q || [lead.company,lead.website,lead.city,lead.region,lead.country,lead.buyerType,...lead.contacts.flatMap(c=>[c.name,c.email,c.phone]),...lead.evidence.map(e=>e.note)].join(" ").toLowerCase().includes(q)) &&
    (!filter || statusOf(lead)===filter) && (!type || lead.buyerType===type) &&
    (!match || lead.evidence.some(e=>e.direct)===(match==="direct")) &&
    (!target || [lead.product,lead.country,lead.region].every((value,i) => ![target.product,target.country,target.region][i] || value.toLowerCase() === [target.product,target.country,target.region][i].toLowerCase() || (mode==="demo" && i===2 && value==="Texas" && target.region.toLowerCase()==="tx")) &&
      (!target.city || lead.city.toLowerCase()===target.city.toLowerCase() || (mode==="demo" && target.city.toLowerCase()==="houston"))));
  if (order) rows.sort((a,b)=>a.company.localeCompare(b.company)*order);
  const lastPage = Math.max(0,Math.ceil(rows.length/pageSize)-1);
  const index = Math.min(lastPage,page);
  const visible = rows.slice(index*pageSize,(index+1)*pageSize);
  const pageIds = visible.map(l=>l.id);
  const allChecked = pageIds.length>0 && pageIds.every(id=>selected.includes(id));
  const eligible = data.leads.filter(l => selected.includes(l.id) && l.reviewed && l.classification==="Business" && readyContact(l,data.suppression));
  return <section className="lead-panel" aria-label="Buyer leads">
    {target && <div className="selection-bar">
      <span>{target.product} · {[target.city,target.region,target.country].filter(Boolean).join(", ")}</span>
      <button className="text-button" onClick={clearTarget}>Show all leads</button>
    </div>}
    <div className="table-tools">
      <label className="search-box"><Search size={17}/><input type="search" aria-label="Search leads" placeholder="Search leads…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
      <button className="button secondary" aria-expanded={showFilters} aria-controls="lead-filters" onClick={()=>setShowFilters(!showFilters)}>
        <ListFilter size={16}/> Filters{filterCount > 0 && " ("+filterCount+")"}
      </button>
      <div className="panel-actions">
        <button className="text-button" disabled={busy} onClick={importCsv}><Upload size={16}/> Import CSV</button>
        <button className="text-button" disabled={!rows.length} onClick={() => exportCsv(rows,data,mode)}><ArrowDownToLine size={16}/> Export CSV</button>
      </div>
    </div>
    <div id="lead-filters" hidden={!showFilters}>
      <div className="filter-group">
        <label className="filter"><select aria-label="Lead status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}><option value="">All statuses</option>{["Ready","Needs review","Contacted","Suppressed"].map(s=><option key={s}>{s}</option>)}</select><ChevronDown size={15}/></label>
        <label className="filter"><select aria-label="Buyer type" value={type} onChange={e=>{setType(e.target.value);setPage(0);}}><option value="">All buyer types</option>{buyerTypes.map(t=><option key={t}>{t}</option>)}</select><ChevronDown size={15}/></label>
        <label className="filter"><select aria-label="Evidence type" value={match} onChange={e=>{setMatch(e.target.value);setPage(0);}}><option value="">All evidence</option><option value="direct">Direct match</option><option value="related">Related category</option></select><ChevronDown size={15}/></label>
        {filterCount > 0 && <button className="text-button" onClick={clearFilters}>Reset filters</button>}
      </div>
    </div>
    {!!selected.length && <div className="selection-bar"><span>{selected.length} selected · {eligible.length} eligible</span><button className="text-button" onClick={()=>setSelected([])}>Clear selection</button><button className="button primary" disabled={!eligible.length} onClick={()=>{setSelected(eligible.map(l=>l.id));startOutreach();}}>Compose outreach <ArrowRight size={16}/></button></div>}
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Buyer lead table">
      <table className="buyer-table"><thead><tr><th className="check-cell"><input type="checkbox" aria-label="Select leads on this page" checked={allChecked} onChange={e=>setSelected(e.target.checked ? [...new Set([...selected,...pageIds])] : selected.filter(id=>!pageIds.includes(id)))}/></th>
      <th aria-sort={order===1?"ascending":order===-1?"descending":"none"}><button className="sort" onClick={()=>{setOrder(order===1?-1:1);setPage(0);}}>Company <ArrowUpDown size={14}/></button></th><th className="desktop-column">Buyer type</th><th className="desktop-column">Product evidence</th><th className="desktop-column">Business email</th><th>Status</th><th><span className="sr-only">Review lead</span></th></tr></thead>
      <tbody>{visible.map(lead=>{
        const contact = readyContact(lead,data.suppression) || lead.contacts.find(c=>c.email);
        const direct = lead.evidence.some(e=>e.direct);
        return <tr key={lead.id}>
          <td className="check-cell"><input type="checkbox" aria-label={"Select "+lead.company} checked={selected.includes(lead.id)} onChange={e=>setSelected(e.target.checked ? [...selected,lead.id] : selected.filter(id=>id!==lead.id))}/></td>
          <td><button className="company" onClick={()=>open(lead)}><span><strong>{lead.company}</strong><small>{[lead.city,lead.region==="Texas"?"TX":lead.region].filter(Boolean).join(", ") || lead.country}</small><small className="mobile-evidence">{direct?"Direct match":lead.evidence.length?"Related category":"No source"}</small></span></button></td>
          <td className="desktop-column">{lead.buyerType}</td><td className="desktop-column">{direct ? <span className="match"><Check size={16}/>Direct match</span> : <span className="quiet">{lead.evidence.length?"Related category":"No source"}</span>}</td>
          <td className="desktop-column">{contact ? <><span className="email">{contact.email}</span>{contact.validation!=="Demo address" && <small>{contact.validation}</small>}</> : <span className="missing">— Missing email</span>}</td>
          <td><Badge text={statusOf(lead)}/></td><td><button className="row-link" aria-label={"Review "+lead.company} onClick={()=>open(lead)}><ChevronRight size={19}/></button></td>
        </tr>;
      })}</tbody></table>
      {!rows.length && <div className="empty"><Inbox size={28}/><strong>No leads found</strong><p>{data.leads.length?"Try a different search or clear the filters.":"Run discovery, import a CSV, or add a lead manually."}</p>{!!data.leads.length&&<button className="button secondary" onClick={()=>{setQuery("");clearFilters();}}>Clear filters</button>}</div>}
    </div>
    <footer className="table-footer"><span>{rows.length ? `Showing ${index*pageSize+1}–${index*pageSize+visible.length} of ${rows.length} leads` : "0 leads"}</span><div><button aria-label="Previous page" disabled={index===0} onClick={()=>setPage(index-1)}><ChevronLeft size={17}/></button><span>Page {index+1} of {lastPage+1}</span><button aria-label="Next page" disabled={index===lastPage} onClick={()=>setPage(index+1)}><ChevronRight size={17}/></button></div></footer>
  </section>;
}

function Discover({mode,data,target,setTarget,run,busy,onLeads}: {mode:Mode;data:Snapshot;target:Target;setTarget:(t:Target)=>void;run:Run;busy:boolean;onLeads:()=>void}) {
  const [draft,setDraft] = useState(target);
  const [result,setResult] = useState<{found:number;imported:number;merged:number;queries:string[];warnings:string[]} | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();setResult(null);
    try { setResult(await run("discover",draft));setTarget(draft); } catch { /* Displayed by workspace. */ }
  }
  return <div className="split"><section className="box"><h2>Search target</h2>
    <form className="form-stack" onSubmit={submit}><Field label="Product" value={draft.product} onChange={product=>setDraft({...draft,product})} required/><Field label="Country" value={draft.country} onChange={country=>setDraft({...draft,country})} required/>
      <div className="form-grid"><Field label="State or region" value={draft.region} onChange={region=>setDraft({...draft,region})}/><Field label="City" value={draft.city} onChange={city=>setDraft({...draft,city})}/></div>
      <div className="form-actions"><button className="button primary" disabled={busy}><Search size={17}/>{busy?"Searching…":"Run discovery"}</button>{mode==="demo"&&<button type="button" className="button secondary" onClick={()=>setDraft(defaultTarget)}>Use Houston example</button>}</div>
    </form></section>
    <section className="box"><h2>{result ? "Discovery results" : "Search sources"}</h2>
    {result ? <><p role="status"><strong>{result.found} {result.found===1?"match":"matches"}</strong> · {result.imported} added · {result.merged} duplicates merged</p>{!result.found && <p>{mode==="demo"?"Try singing bowls in Houston, Texas for the seeded sample.":"Try a nearby city or a broader product term."}</p>}<ul className="query-list">{result.queries.map(q=><li key={q}><Search size={16}/>{q}</li>)}</ul>{result.warnings.map(w=><p className="inline-error" key={w}>{w}</p>)}<button className="button primary" onClick={onLeads}>Review buyer leads <ArrowRight size={16}/></button></>
    : <><p>{mode==="demo"?"The demo uses Houston-area samples and displays the queries a live search would use.":data.searchConfigured?"Brave Search supplies company pages and directory listings. Review each source to verify its buyer evidence and location.":"Live search requires a Brave Search API key on the server. You can still add or import leads."}</p><ul className="query-list">{["Retailers","Wellness stores","Wholesalers","Distributors","Potential importers"].map(item=><li key={item}><Search size={16}/>{item}</li>)}</ul></>}
    </section></div>;
}

function Modal({title,children,onClose,panel}: {title:string;children:ReactNode;onClose:()=>void;panel?:boolean}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} className={panel?"dialog drawer":"dialog"} aria-labelledby="dialog-title" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget) onClose();}}>
    <div className="dialog-content"><header><h2 id="dialog-title">{title}</h2><button className="row-link" aria-label="Close dialog" onClick={onClose}><X size={21}/></button></header>{children}</div>
  </dialog>;
}

function Field({label,value,onChange,required,type="text",placeholder}: {label:string;value:string;onChange:(s:string)=>void;required?:boolean;type?:string;placeholder?:string}) {
  return <label className="field"><span>{label}</span><input required={required} type={type} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></label>;
}
function Area({label,value,onChange,rows=3}: {label:string;value:string;onChange:(s:string)=>void;rows?:number}) {
  return <label className="field"><span>{label}</span><textarea value={value} rows={rows} onChange={e=>onChange(e.target.value)}/></label>;
}
function Select({label,value,onChange,options}: {label:string;value:string;onChange:(s:string)=>void;options:readonly string[]}) {
  return <label className="field"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></label>;
}
function LeadEditor({value,mode,target,run,busy,onSave}:{value:Lead|"new";mode:Mode;target:Target;run:Run;busy:boolean;onSave:(value:string)=>void}) {
  const old = value==="new" ? null : value;
  const blankContact = { name:"",email:"",phone:"",source:"",validation:"Missing email" };
  const [lead,setLead] = useState<Lead>(old || {...target,id:"",company:"",website:"",buyerType:"Unclassified",classification:"Unclear",rationale:"",reviewed:false,contacts:[blankContact],evidence:[]});
  const [source,setSource] = useState("");
  const [note,setNote] = useState("");
  const [direct,setDirect] = useState(false);
  const [local,setLocal] = useState("");
  const [recheck,setRecheck] = useState(false);
  const change = (key:keyof Lead,value:string|boolean) => setLead({...lead,[key]:value});
  const updateContact = (index:number,key:keyof Contact,value:string) => setLead({...lead,contacts:lead.contacts.map((c,i)=>i===index?{...c,[key]:value}:c)});
  async function save(e: FormEvent) {
    e.preventDefault();setLocal("");
    try {
      const result = await run<{merged:number}>("save",{...lead,source,evidence:note,direct,recheck});
      onSave(result.merged ? "Duplicate merged. Contacts and source evidence retained." : "Buyer lead saved.");
    } catch (error) {setLocal((error as Error).message);}
  }
  async function classifyLead() {
    setLocal("");
    try {const result = await run<Pick<Lead,"classification"|"buyerType"|"rationale">>("classify",{id:lead.id});setLead({...lead,...result});}
    catch (error) {setLocal((error as Error).message);}
  }
  return <form onSubmit={save} className="form-stack editor">
    <details className="fold" open={!old}>
      <summary>{old ? "Edit company and location" : "Company details"}</summary>
      <div className="form-stack">
    <Field label="Company name" value={lead.company} onChange={s=>change("company",s)} required/>
    <Field label="Website" value={lead.website} onChange={s=>change("website",s)} placeholder="https://company.com"/>
    <div className="form-grid">{(["product","country","region","city"] as const).map(key=><Field key={key} label={{product:"Product",country:"Country",region:"State or region",city:"City"}[key]} value={lead[key]} onChange={s=>change(key,s)}/>)}</div>
      </div>
    </details>
    <div className="editor-section"><h3>Product evidence</h3>
      {lead.evidence.map((e,i)=><div className="evidence-entry" key={i}><Badge text={e.direct?"Direct match":"Related category"}/><p>{e.note}</p>{e.url&&<a href={e.url} target="_blank" rel="noreferrer">Open source <ExternalLink size={14}/></a>}</div>)}
      <details className="fold" open={!lead.evidence.length}><summary>Add evidence</summary><div className="form-stack">
      <Field label="Add source URL" value={source} onChange={setSource} placeholder="Company page, directory, or trade show"/>
      <Area label="Matching evidence" value={note} onChange={setNote}/>
      <label className="checkbox-label"><input type="checkbox" checked={direct} onChange={e=>setDirect(e.target.checked)}/> Source directly mentions the product</label>
      </div></details>
    </div>
    <div className="editor-section"><h3>Business contacts</h3>
      {lead.contacts.map((contact,i)=><div className="contact-fields" key={i}>
        <div className="form-grid"><Field label="Contact name" value={contact.name} onChange={s=>updateContact(i,"name",s)}/><Field label="Phone" value={contact.phone} onChange={s=>updateContact(i,"phone",s)}/></div>
        <Field label="Business email" value={contact.email} onChange={s=>updateContact(i,"email",s)}/>
        <details className="fold"><summary>Contact source and options</summary><div className="form-stack">
        <Field label="Contact source URL" value={contact.source} onChange={s=>updateContact(i,"source",s)}/>
        {contact.source && /^https?:\/\//.test(contact.source) && <a className="text-button" href={contact.source} target="_blank" rel="noreferrer">Open contact source <ExternalLink size={14}/></a>}
        <button type="button" className="text-button" onClick={()=>setLead({...lead,contacts:lead.contacts.filter((_,index)=>index!==i)})}>Remove contact</button>
        </div></details>
        {old && <Badge text={contact.validation}/>}
      </div>)}
      <button type="button" className="button secondary" onClick={()=>setLead({...lead,contacts:[...lead.contacts,{...blankContact}]})}><Plus size={16}/> Add contact</button>
      {mode==="live" && <><label className="checkbox-label"><input type="checkbox" checked={recheck} onChange={e=>setRecheck(e.target.checked)}/> Recheck email on save</label>
      <p className="quiet">Syntax and domain MX checks do not establish that a mailbox exists.</p></>}
    </div>
    <div className="editor-section"><h3>Buyer classification</h3>
      {old && <button type="button" className="button secondary" disabled={busy} onClick={()=>void classifyLead()}>Suggest classification</button>}
      <div className="form-grid"><Select label="Classification" value={lead.classification} onChange={s=>change("classification",s)} options={["Business","Individual","Unclear"]}/><Select label="Buyer type" value={lead.buyerType} onChange={s=>change("buyerType",s)} options={buyerTypes}/></div>
      <Area label="Classification rationale" value={lead.rationale} onChange={s=>change("rationale",s)}/>
    </div>
    <div className="review-actions">
      <label className="checkbox-label"><input type="checkbox" checked={lead.reviewed} onChange={e=>change("reviewed",e.target.checked)}/> I reviewed the buyer and its contact details</label>
    {local&&<p role="alert" className="inline-error">{local}</p>}
    <button className="button primary" disabled={busy}>{busy?"Checking and saving…":"Save buyer lead"}</button>
    </div>
  </form>;
}

function Outreach({data,mode,selected,setSelected,run,busy,back,setNotice,setError,historyFirst,publicDemo}:{
  data:Snapshot; mode:Mode; selected:string[]; setSelected:(ids:string[])=>void; run:Run; busy:boolean; back:()=>void; setNotice:(s:string)=>void; setError:(s:string)=>void; historyFirst:boolean; publicDemo:boolean;
}) {
  const [tab,setTab] = useState(historyFirst ? "history" : "compose");
  const [fields,setFields] = useState<Template>(data.template);
  const [name,setName] = useState(mode==="demo"?"Houston singing bowl introduction":"");
  const [saved,setSaved] = useState("");
  const [attachment,setAttachment] = useState<{data:string;name:string;url:string} | null>(null);
  const [preview,setPreview] = useState<{signature:string;recipients:{lead:Lead;contact:Contact}[];campaign:string;ids:string[]} | null>(null);
  const [previewIndex,setPreviewIndex] = useState(0);
  const [confirmed,setConfirmed] = useState(false);
  const [pdfView,setPdfView] = useState(false);
  const [email,setEmail] = useState("");
  const [local,setLocal] = useState("");
  const campaign = data.campaigns.find(c=>c.id===saved);
  const values = campaign || fields;
  const eligible = data.leads.filter(l=>l.reviewed && l.classification==="Business" && !!readyContact(l,data.suppression));
  const ready = eligible.filter(l=>selected.includes(l.id));
  const first = ready[0];
  const firstContact = first && readyContact(first,data.suppression);
  const [catalogUrl,setCatalogUrl] = useState("");
  const pdfUrl = campaign ? publicDemo ? catalogUrl : "/api/catalog/"+campaign.catalog+"?mode="+mode : attachment?.url;
  async function openCatalog() {
    if (campaign && publicDemo) {
      try {
        const {loadCatalog} = await import("@/lib/browser-demo");
        const blob = await loadCatalog(campaign.catalog);
        if (!blob) throw new Error("Catalog unavailable.");
        setCatalogUrl(URL.createObjectURL(blob));
      } catch (error) { setError((error as Error).message); return; }
    }
    setPdfView(true);
  }
  useEffect(() => () => { if (catalogUrl) URL.revokeObjectURL(catalogUrl); },[catalogUrl]);
  useEffect(() => () => { if (attachment) URL.revokeObjectURL(attachment.url); },[attachment]);
  function change<K extends keyof Template>(key:K,value:Template[K]) { setFields({...fields,[key]:value}); }
  async function attach(file:File) {
    if (file.size > 5_000_000 || !file.name.toLowerCase().endsWith(".pdf") || await file.slice(0,5).text() !== "%PDF-") {
      setError("Choose a valid PDF under 5 MB.");return;
    }
    const encoded = await readFile(file);
    setAttachment({data:encoded.split(",")[1],name:file.name,url:URL.createObjectURL(new Blob([file],{type:"application/pdf"}))});
    setError("");
  }
  async function sample() {
    try {
      const response = await fetch("/sample-catalog.pdf");
      if (!response.ok) throw new Error("Could not load the sample catalog.");
      await attach(new File([await response.blob()],"Houston-demo-catalog.pdf",{type:"application/pdf"}));
    } catch (error) { setError((error as Error).message); }
  }
  async function review(e:FormEvent) {
    e.preventDefault();setLocal("");
    if (!ready.length) {setError("Choose at least one eligible recipient.");return;}
    if (!campaign && !attachment) {setError("Attach a catalog PDF before reviewing.");return;}
    try {
      const ids = ready.map(l=>l.id);
      const details = await run<{signature:string;recipients:{lead:Lead;contact:Contact}[]}>("preview",{ids});
      const id = campaign?.id || (await run<{id:string}>("campaign",{name,...fields,filename:attachment?.name,pdf:attachment?.data})).id;
      setSaved(id);setPreviewIndex(0);setConfirmed(false);setPreview({...details,campaign:id,ids});
    } catch { /* Displayed by workspace. */ }
  }
  async function sendNow() {
    if (!preview || !confirmed) return;
    try {
      const result = await run<{sent:number;failed:number;skipped:number}>("send",{campaign:preview.campaign,ids:preview.ids,signature:preview.signature,confirmed});
      setPreview(null);setTab("history");
      setNotice(`${result.sent} ${mode==="demo"?"simulated":"accepted by Gmail"} · ${result.failed} failed or uncertain · ${result.skipped} skipped.`);
    } catch (error) {setLocal((error as Error).message);}
  }
  function startCampaign() {
    setSaved("");setName("");setAttachment(null);setFields(data.template);
  }
  return <>
    <div className="tabs" role="group" aria-label="Outreach section">{[["compose","Compose"],["history","Send history"],["suppression","Suppression list"]].map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</div>
    {tab==="compose" && <form className="split outreach" onSubmit={review}>
      <div className="stack">
        <section className="box">
          <div className="row-between"><h2>Campaign</h2>{campaign&&<button type="button" className="text-button" onClick={startCampaign}><Plus size={16}/> New campaign</button>}</div>
          <div className="form-stack">
            {data.campaigns.length > 0 && <label className="field"><span>Saved campaigns</span><select value={saved} onChange={e=>{setSaved(e.target.value);}}><option value="">New campaign</option>{data.campaigns.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            {campaign ? <p className="quiet">Saved campaign · {campaign.name}</p> : <Field label="Campaign name" required value={name} onChange={setName}/>}
          </div>
        </section>
        <section className="box">
          <div className="row-between"><h2>Recipients <span className="table-count">{ready.length}</span></h2><button type="button" className="text-button" onClick={back}><ArrowLeft size={16}/> Buyer leads</button></div>
          {!eligible.length && <p>Review a business lead and check its email before composing outreach.</p>}
          {!!eligible.length && <div className="recipients">{eligible.map(lead=><label key={lead.id} className="checkbox-label"><input type="checkbox" checked={selected.includes(lead.id)} onChange={e=>setSelected(e.target.checked?[...selected,lead.id]:selected.filter(id=>id!==lead.id))}/><span>{lead.company}<small>{readyContact(lead,data.suppression)?.email}</small></span></label>)}</div>}
        </section>
        <section className="box">
          <h2>Introduction</h2>
          {campaign ? <><p>{campaign.subject}</p><p className="mail-body">{campaign.message}</p></> : <div className="form-stack">
            <p className="quiet">Personalize with {"{{company}}"}, {"{{greeting}}"}, {"{{name}}"}, {"{{product}}"}, or {"{{city}}"}.</p>
            <Field label="Subject" required value={fields.subject} onChange={v=>change("subject",v)}/><Area label="Message" rows={7} value={fields.message} onChange={v=>change("message",v)}/>
            <details className="fold" open={mode==="live"}>
              <summary>Sender, address and opt-out</summary>
              <div className="form-stack">
            <Field label="Sender identification" required value={fields.sender} onChange={v=>change("sender",v)}/>
            <Field label="Mailing address" required value={fields.address} onChange={v=>change("address",v)}/>
            <Area label="Opt-out text" value={fields.optout} onChange={v=>change("optout",v)}/>
              </div>
            </details>
            <button type="button" className="button secondary" disabled={busy} onClick={async()=>{try{await run("template",fields);setNotice("Email template saved.");}catch{}}}>Save as template</button>
          </div>}
        </section>
      </div>
      <div className="stack">
        {mode==="live" && <section className="box"><h2>Gmail sender</h2>{data.gmail?<p>{data.gmail}</p>:data.gmailConfigured?<a className="button secondary" href="/api/gmail/connect">Connect Gmail <ExternalLink size={16}/></a>:<p>Configure Google OAuth on the server to connect Gmail.</p>}</section>}
        <section className="box"><h2>Catalog PDF</h2><p>Required for every campaign · up to 5 MB.</p>
          {!campaign && <div className="form-stack"><label className="upload-area"><Upload size={21}/><span>Choose a PDF</span><input type="file" aria-label="Catalog PDF" accept=".pdf,application/pdf" onChange={e=>{const file=e.target.files?.[0]; if(file) void attach(file).catch(error=>setError(error.message));e.target.value="";}}/></label>
            {mode==="demo" && <button type="button" className="button secondary" onClick={()=>void sample()}>Use sample PDF</button>}</div>}
          {(campaign || attachment) && <div className="file-row"><FileText size={20}/><span>{campaign?.filename || attachment?.name}</span><button type="button" className="text-button" onClick={()=>void openCatalog()}>Preview</button></div>}
        </section>
        <section className="box preview-box"><h2>{mode==="demo" ? "Simulation preview" : "Recipient preview"}</h2>
          {first && firstContact ? <><div className="mail-meta"><strong>To</strong><span>{firstContact.email}</span><strong>Subject</strong><span>{personalize(values.subject,first,firstContact)}</span></div><p className="mail-body">{personalize(values.message,first,firstContact)}</p><p className="mail-body">{[values.sender,values.address,values.optout].filter(Boolean).join("\n\n")}</p></> : <p>Choose a recipient to see the personalized message.</p>}
          <button className="button primary" disabled={busy || !(campaign || attachment) || !ready.length || (mode==="live" && !data.gmail)}>Review selected recipients <ArrowRight size={16}/></button>
        </section>
      </div>
    </form>}
    {tab==="history" && <section className="lead-panel"><div className="section-top"><div><h2>Send history</h2><p>{mode==="demo"?"Activity recorded for simulated sends.":"Sent means Gmail accepted the message. Delivery and replies require separate evidence."}</p></div></div>
      <div className="table-scroll" role="region" aria-label="Send history table" tabIndex={0}>
        <table className="history-table"><thead><tr><th>Recipient</th><th>Campaign and subject</th><th>Time</th><th>Result</th></tr></thead>
          <tbody>{data.history.map((item,i)=><tr key={i}><td>{item.recipient}</td><td><strong>{item.campaign}</strong><small>{item.subject}</small></td><td><time dateTime={item.date}>{date(item.date)}</time></td><td><Badge text={item.result}/><small>{item.detail}</small></td></tr>)}</tbody>
        </table>
        {!data.history.length && <div className="empty"><Send size={25}/><strong>No send attempts yet</strong><p>Results will appear after you confirm outreach.</p><button className="button secondary" onClick={()=>setTab("compose")}>Go to compose</button></div>}
      </div></section>}
    {tab==="suppression" && <section className="box"><h2>Suppression list</h2><p>Block future outreach to addresses that opt out.</p>
      <form className="inline-form" onSubmit={async e=>{e.preventDefault();try{await run("suppress",{email});setEmail("");setNotice("Address added to suppression list.");}catch{}}}><Field label="Email to suppress" value={email} onChange={setEmail} type="email" required/><button disabled={busy} className="button primary"><Plus size={16}/> Suppress address</button></form>
      {!!data.suppression.length ? <ul className="suppression-list">{data.suppression.map(address=><li key={address}><span>{address}</span><button disabled={busy} className="button secondary" onClick={async()=>{try{await run("suppress",{email:address,remove:true});setNotice("Address removed from suppression list.");}catch{}}}>Remove</button></li>)}</ul> : <p className="quiet">No addresses are suppressed in this workspace.</p>}
    </section>}
    {pdfView && pdfUrl && <Modal title="Catalog preview" onClose={()=>setPdfView(false)}><iframe title="Product catalog PDF" className="pdf-frame" src={pdfUrl}/><a href={pdfUrl} target="_blank" rel="noreferrer">Open PDF in a new tab <ExternalLink size={15}/></a></Modal>}
    {preview && <Modal title={mode==="demo"?"Confirm simulated outreach":"Confirm Gmail send"} onClose={()=>{if(!busy)setPreview(null);}}>
      <p>{preview.recipients.length} selected · {campaign?.filename || attachment?.name}</p>
      <label className="field"><span>Recipient to preview</span><select value={previewIndex} onChange={e=>setPreviewIndex(Number(e.target.value))}>{preview.recipients.map(({lead,contact},i)=><option key={lead.id} value={i}>{lead.company} · {contact.email}</option>)}</select></label>
      {(() => {const {lead,contact}=preview.recipients[previewIndex];return <div className="confirm-mail"><strong>{personalize(values.subject,lead,contact)}</strong><p className="mail-body">{[personalize(values.message,lead,contact),values.sender,values.address,values.optout].join("\n\n")}</p></div>;})()}
      <label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {mode==="demo"?"Simulate sending to these selected recipients":"Send this message and attachment to these selected recipients"}</label>
      {local&&<p role="alert" className="inline-error">{local}</p>}
      <div className="form-actions"><button className="button secondary" disabled={busy} onClick={()=>setPreview(null)}>Back to campaign</button><button className="button primary" disabled={busy||!confirmed} onClick={()=>void sendNow()}><Send size={16}/>{busy?"Recording…":mode==="demo"?"Simulate send":"Send with Gmail"}</button></div>
    </Modal>}
  </>;
}
