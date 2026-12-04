import ProjectHostedJobPanel from "@/components/developer/ProjectHostedJobPanel";
import ProjectPrivateSnapshotPanel from "@/components/developer/ProjectPrivateSnapshotPanel";
import ProjectPeerRevisionPanel from "@/components/developer/ProjectPeerRevisionPanel";
import { applyLocalCompletion } from "@/lib/developerCompletion.mjs";
import { exportProjectTypeReport } from "@/lib/developerTypeReport.mjs";
import { appendRuntimeHistory, summarizeRuntimeHistory } from "@/lib/developerRuntimeHistory.mjs";
import { RUNTIME_PLAN_STORAGE, saveRuntimePlan, loadRuntimePlan, deleteRuntimePlan, runtimeStepNeedsValue } from "@/lib/developerRuntimePlanStorage.mjs";
import { executeRuntimeSuite, validateRuntimeSuite, exportRuntimeSuiteReport } from "@/lib/developerRuntimeSuite.mjs";
import { runtimeAssertionRequest, acceptRuntimeAssertion, RUNTIME_ASSERTION_LIMIT } from "@/lib/developerRuntimeAssertions.mjs";
async function loadPreviewCompiler() {
  const [compiler, { bundledPreviewReact }] = await Promise.all([
    import("@/lib/developerLocalPreviewModules.mjs"),
    import("@/lib/developerPreviewReactBrowser.mjs"),
  ]);
  return { ...compiler, bundledPreviewReact };
}
import { previewModuleLocation, previewScriptBaseLine } from "@/lib/developerPreviewLocations.mjs";
import { acceptPreviewConsoleEvent, PREVIEW_LOG_LIMIT } from "@/lib/developerPreviewConsole.mjs";
import WorkspaceArtifactSave from "@/components/workspace/WorkspaceArtifactSave";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Download, FilePlus2, FolderOpen, Play, RotateCcw, Save, ShieldCheck, Trash2, Upload, WandSparkles, FileJson, FileCheck2, Files, ListFilter, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  PREVIEW_VIEWPORTS, developerPreviewWidth, developerLinePosition,
  mergeDeveloperLocalTextFiles, readDeveloperLocalTextFiles,
  restoreSavedDeveloperFile,
} from "@/lib/developerLocalWorkflows.mjs";
import ProjectInspectionPanel from "@/components/developer/ProjectInspectionPanel";
import ProjectDependencyPanel from "@/components/developer/ProjectDependencyPanel";
import ProjectReleaseHandoffPanel from "@/components/developer/ProjectReleaseHandoffPanel";
import ProjectRecoveryPanel from "@/components/developer/ProjectRecoveryPanel";
import ProjectRevisionReviewPanel from "@/components/developer/ProjectRevisionReviewPanel";
import ProjectTestSuitePanel from "@/components/developer/ProjectTestSuitePanel";
import {
  createDeveloperEditHistory, developerEditHistoryCounts,
  editDeveloperWithHistory, stepDeveloperEditHistory,
} from "@/lib/developerRevisionTools.mjs";
import { exportDeveloperPreflight, runDeveloperPreflight } from "@/lib/developerProjectPreflight.mjs";
import { replaceDeveloperFileText } from "@/lib/developerProjectInspection.mjs";
import { duplicateDeveloperFile, editorCursorInfo, editorTabChange, exportJavascriptValidationReport, filterProjectFilenames, formatProjectJson, normalizeProjectWhitespace, validateProjectJavascript } from "@/lib/developerEditorUtils.mjs";
import {
  PROJECT_STORAGE_KEY, MAX_PROJECT_FILES, MAX_SAVED_PROJECTS,
  addDeveloperFile, checkDeveloperProject, createDeveloperProject, editDeveloperFile,
  exportDeveloperProject, importDeveloperProject, normalizeDeveloperProject,
  normalizeSavedDeveloperProjects, previewDeveloperProject, removeDeveloperFile,
  renameDeveloperFile, saveDeveloperProject,
} from "@/lib/developerProjectLab.mjs";

type Project = ReturnType<typeof normalizeDeveloperProject>;
type Template = "starter" | "landing" | "blank" | "react";
type Feedback = { message: string; error: boolean } | null;

function readSaved(): Project[] {
  try { return normalizeSavedDeveloperProjects(JSON.parse(localStorage.getItem(PROJECT_STORAGE_KEY) || "[]")); }
  catch { return []; }
}
function download(name: string, data: string, mime = "application/json;charset=utf-8") {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DeveloperProjectLab() {
  const [project, setProject] = useState<Project>(() => createDeveloperProject("starter", crypto.randomUUID()));
  const [editHistory, setEditHistory] = useState(() => createDeveloperEditHistory(project.id));
  const [activeFile, setActiveFile] = useState("index.html");
  const [newFileName, setNewFileName] = useState("");
  const [renameName, setRenameName] = useState("");
  const [importText, setImportText] = useState("");
  const [saved, setSaved] = useState<Project[]>(readSaved);
  const [savedCopy, setSavedCopy] = useState("");
  const [checkpoints, setCheckpoints] = useState<Project[]>([]);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewSource, setPreviewSource] = useState("");
  const [previewRun, setPreviewRun] = useState(0);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const consoleSession = useRef("");
  const consoleCount = useRef(0);
  const runtimeLocations=useRef<{base:number;lines:Record<number,{file:string;line:number}>}|null>(null);
  const [previewLogs,setPreviewLogs] = useState<Array<{level:string;text:string;location?:{line:number;column:number};source?:{file:string;line:number}}>>([]);
  const pendingAssertion=useRef<{id:string;timer:number;resolve?:(status:string)=>void}|null>(null);
  const suiteGeneration=useRef(0);
  const [suitePlan,setSuitePlan]=useState<Array<{element:string;kind:string;expected:string|null}>>([]);
  const [suiteResults,setSuiteResults]=useState<Array<{kind:string;status:string}>>([]);
  const [suiteBusy,setSuiteBusy]=useState(false);
  const [suiteStopOnFailure,setSuiteStopOnFailure]=useState(false);
  const [suiteComplete,setSuiteComplete]=useState(false);
  const [runtimeHistory,setRuntimeHistory]=useState<Array<{checks:Array<{kind:string;status:string}>;durationMs:number;finishedAt:number}>>([]);
  const cancelPending=()=>{const pending=pendingAssertion.current;if(pending){window.clearTimeout(pending.timer);pendingAssertion.current=null;pending.resolve?.("cancelled");}setAssertBusy(false);};
  const cancelSuite=()=>{suiteGeneration.current++;cancelPending();setSuiteBusy(false);setSuiteComplete(false);};
  const assertionCount=useRef(0);
  const [assertElement,setAssertElement]=useState("result");
  const [assertKind,setAssertKind]=useState("exists");
  const [assertExpected,setAssertExpected]=useState("");
  const [assertResult,setAssertResult]=useState("");
  const [assertBusy,setAssertBusy]=useState(false);
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      const pending=pendingAssertion.current;
      if(pending){
        const status=acceptRuntimeAssertion(event,previewFrame.current?.contentWindow,consoleSession.current,pending.id);
        if(status){window.clearTimeout(pending.timer);pendingAssertion.current=null;setAssertBusy(false);if(pending.resolve)pending.resolve(status);else setAssertResult(status);return;}
      }
      if(consoleCount.current>=PREVIEW_LOG_LIMIT)return;
      const row=acceptPreviewConsoleEvent(event,previewFrame.current?.contentWindow,consoleSession.current);
      if(row){
        consoleCount.current++;
        const mapping=runtimeLocations.current;
        const source=row.location&&mapping?previewModuleLocation(row.location.line,mapping.base,mapping.lines):null;
        setPreviewLogs(rows=>[...rows,source?{...row,source}:row]);
      }
    };
    window.addEventListener("message",receive);
    return ()=>{window.removeEventListener("message",receive);suiteGeneration.current++;const pending=pendingAssertion.current;if(pending){window.clearTimeout(pending.timer);pendingAssertion.current=null;pending.resolve?.("cancelled");}};
  },[]);
  const previewRequest = useRef(0);
  const clearPreviewSession=()=>{previewRequest.current++;cancelSuite();setSuiteResults([]);assertionCount.current=0;setAssertBusy(false);setAssertResult("");consoleSession.current="";consoleCount.current=0;runtimeLocations.current=null;setPreviewLogs([]);};
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [importReplacing, setImportReplacing] = useState(false);
  const [importingFiles, setImportingFiles] = useState(false);
  const [lineTarget, setLineTarget] = useState("1");
  const [previewMode, setPreviewMode] = useState("fluid");
  const [previewEntry, setPreviewEntry] = useState("index.html");
  const [moduleMode,setModuleMode]=useState(false);
  const [moduleEntry,setModuleEntry]=useState("app.js");
  const previewScroller = useRef<HTMLDivElement>(null);
  // Width changes must not leave the new viewport horizontally offset.
  // Reset only on mode changes; ordinary scrolling and iframe state stay intact.
  useLayoutEffect(() => {
    if (previewScroller.current) previewScroller.current.scrollLeft = 0;
  }, [previewMode]);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const quickOpenRef = useRef<HTMLInputElement>(null);
  const [quickOpen, setQuickOpen] = useState("");
  const [cursor, setCursor] = useState({line:1,column:1,selected:0,lines:1,chars:0});
  const [jsValidation, setJsValidation] = useState<{ filesChecked: number; issues: Array<{file:string;line:number;column:number;code:number;message:string}>; truncated:boolean } | null>(null);
  const [jsSource, setJsSource] = useState("");
  const [validatingJs, setValidatingJs] = useState(false);
  const [typeReport,setTypeReport]=useState<ReturnType<typeof import("@/lib/developerTypecheck.mjs").checkProjectTypes>|null>(null);
  const [typeSignature,setTypeSignature]=useState("");
  const [typeBusy,setTypeBusy]=useState(false);
  const [symbolResult,setSymbolResult]=useState<{signature:string;file:string;position:number;data:ReturnType<typeof import("@/lib/developerIntelligence.mjs").inspectLocalSymbol>}|null>(null);
  const [symbolBusy,setSymbolBusy]=useState(false);
  const [symbolError,setSymbolError]=useState("");
  const [preflight, setPreflight] = useState<Awaited<ReturnType<typeof runDeveloperPreflight>> | null>(null);
  const [preflightSource, setPreflightSource] = useState("");
  const [preflightRunning, setPreflightRunning] = useState(false);
  const [selection, setSelection] = useState<{ file: string; index: number; length: number } | null>(null);
  const file = project.files.find((item) => item.name === activeFile) || project.files[0];
  const editCounts = developerEditHistoryCounts(editHistory, project, file.name);
  const currentSource = JSON.stringify(project.files);
  const typeCurrent=JSON.stringify([project.id,currentSource]);
  const typeStale=typeReport!==null&&typeSignature!==typeCurrent;
  const symbolStale=!!symbolResult&&(symbolResult.signature!==typeCurrent||symbolResult.file!==file.name);
  const inspectSymbol=async()=>{
    const editor=editorRef.current;if(!editor||symbolBusy||! /\.(?:js|jsx|ts|tsx)$/i.test(file.name))return;
    const position=editor.selectionStart;
    if(editor.selectionEnd!==position){setSymbolError("Place the caret at a symbol or completion prefix.");return;}
    setSymbolBusy(true);setSymbolResult(null);setSymbolError("");
    try{const {inspectBrowserSymbol}=await import("@/lib/developerTypecheckBrowser.mjs");const data=await inspectBrowserSymbol(project,file.name,position);setSymbolResult({signature:typeCurrent,file:file.name,position,data});}
    catch{setSymbolError("Local symbol analysis unavailable.");}finally{setSymbolBusy(false);}
  };
  const runTypecheck=async()=>{
    if(typeBusy)return;
    setTypeBusy(true);setTypeReport(null);
    try{const {checkBrowserProjectTypes}=await import("@/lib/developerTypecheckBrowser.mjs");const checked=await checkBrowserProjectTypes(project);setTypeReport(checked);setTypeSignature(typeCurrent);}
    catch{alert("Type checking unavailable; no passing result recorded.",true);}
    finally{setTypeBusy(false);}
  };
  const fileMatches = useMemo(() => filterProjectFilenames(project, quickOpen), [project, quickOpen]);
  const jsStale = jsValidation !== null && jsSource !== currentSource;
  const preflightStale = preflight !== null && preflightSource !== currentSource;
  const dirty = savedCopy !== JSON.stringify(project);
  const htmlEntries = project.files.filter(item=>/\.html$/i.test(item.name));
  const selectedEntry = htmlEntries.find(item=>item.name===previewEntry)?.name || htmlEntries.find(item=>item.name.toLowerCase()==="index.html")?.name || htmlEntries[0]?.name || "";
  const jsEntries=project.files.filter(item=>/\.(?:js|ts|jsx|tsx)$/i.test(item.name)&&!/\.d\.ts$/i.test(item.name));
  const selectedModule=jsEntries.find(item=>item.name===moduleEntry)?.name || jsEntries[0]?.name || "";
  const previewSignature = JSON.stringify([project.id,selectedEntry,currentSource,moduleMode,moduleMode?selectedModule:""]);
  useLayoutEffect(() => () => { previewRequest.current++; }, [previewSignature]);
  const previewStale = previewHtml !== null && previewSource !== previewSignature;
  // Compare only the same working plan, values, policy and selected entry.
  // Source edits deliberately do not reset history: regression testing compares revisions.
  useLayoutEffect(()=>{setRuntimeHistory([]);},[project.id,selectedEntry,moduleMode,moduleMode?selectedModule:"",suitePlan,suiteStopOnFailure]);
  const runtimeTrend=summarizeRuntimeHistory(runtimeHistory);
  useLayoutEffect(()=>{if(previewStale){cancelSuite();setSuiteResults([]);}},[previewStale,previewSignature]);
  const runDomAssertion=()=>{
    if(!previewHtml||previewStale||suiteBusy||pendingAssertion.current||assertionCount.current>=RUNTIME_ASSERTION_LIMIT)return;
    const frame=previewFrame.current?.contentWindow;if(!frame)return;
    try{
      const id=crypto.randomUUID();
      const request=runtimeAssertionRequest(consoleSession.current,id,assertElement,assertKind,assertExpected);
      assertionCount.current++;setAssertBusy(true);setAssertResult("");
      pendingAssertion.current={id,timer:window.setTimeout(()=>{if(pendingAssertion.current?.id===id){pendingAssertion.current=null;setAssertBusy(false);setAssertResult("timeout");}},3000)};
      frame.postMessage(request,"*");
    }catch(cause){if(pendingAssertion.current)window.clearTimeout(pendingAssertion.current.timer);pendingAssertion.current=null;setAssertBusy(false);setAssertResult(cause instanceof Error?cause.message:"unavailable");}
  };
  const startRuntimeSuite=async()=>{
    if(!previewHtml||previewStale||suiteBusy||pendingAssertion.current)return;
    let checks;
    try{checks=validateRuntimeSuite(suitePlan);}catch(cause){setAssertResult(cause instanceof Error?cause.message:"Invalid suite");return;}
    if(checks.length>RUNTIME_ASSERTION_LIMIT-assertionCount.current){setAssertResult("Run preview again for enough remaining checks.");return;}
    const frame=previewFrame.current?.contentWindow,session=consoleSession.current;
    if(!frame||!session)return;
    const generation=++suiteGeneration.current;
    const current=()=>generation===suiteGeneration.current&&session===consoleSession.current&&frame===previewFrame.current?.contentWindow;
    setSuiteBusy(true);setSuiteComplete(false);setSuiteResults([]);
    const startedAt=performance.now();
    const results=await executeRuntimeSuite(checks,check=>new Promise<string>(resolve=>{
      if(!current()){resolve("cancelled");return;}
      const id=crypto.randomUUID(),request=runtimeAssertionRequest(session,id,check.element,check.kind,check.expected);
      assertionCount.current++;
      pendingAssertion.current={id,resolve,timer:window.setTimeout(()=>{if(pendingAssertion.current?.id===id){pendingAssertion.current=null;resolve("timeout");}},3000)};
      try{frame.postMessage(request,"*");}catch{window.clearTimeout(pendingAssertion.current.timer);pendingAssertion.current=null;resolve("unavailable");}
    }),current,setSuiteResults,suiteStopOnFailure);
    if(current()){
      setSuiteResults(results);setSuiteComplete(true);setSuiteBusy(false);
      const duration=Math.max(0,Math.round(performance.now()-startedAt)),finishedAt=Date.now();
      if(duration<=600000&&!results.some(row=>row.status==="cancelled"))setRuntimeHistory(rows=>appendRuntimeHistory(rows,results,duration,finishedAt));
    }
  };
  const persistRuntimePlan=()=>{
    if(suiteBusy||!saved.some(item=>item.id===project.id))return;
    try{
      localStorage.setItem(RUNTIME_PLAN_STORAGE,saveRuntimePlan(localStorage.getItem(RUNTIME_PLAN_STORAGE)||"[]",project.id,suitePlan,suiteStopOnFailure));
      setAssertResult("Saved runtime step structure only. Expected values were not stored.");
    }catch(cause){setAssertResult(cause instanceof Error?cause.message:"Could not save runtime plan.");}
  };
  const restoreRuntimePlan=()=>{
    if(suiteBusy||assertBusy)return;
    try{
      const plan=loadRuntimePlan(localStorage.getItem(RUNTIME_PLAN_STORAGE)||"[]",project.id);
      if(!plan){setAssertResult("No saved runtime plan for this project.");return;}
      if(suitePlan.length&&!window.confirm("Replace the current runtime plan?"))return;
      setSuitePlan(plan.steps);setSuiteStopOnFailure(plan.stopOnFailure);setSuiteResults([]);setSuiteComplete(false);
      setAssertResult("Loaded runtime plan. Re-enter every omitted test value before running.");
    }catch(cause){setAssertResult(cause instanceof Error?cause.message:"Could not load runtime plan.");}
  };
  const removeRuntimePlan=()=>{
    if(suiteBusy||assertBusy||!window.confirm("Delete the saved runtime plan for this project? Current working steps are unchanged."))return;
    try{
      localStorage.setItem(RUNTIME_PLAN_STORAGE,deleteRuntimePlan(localStorage.getItem(RUNTIME_PLAN_STORAGE)||"[]",project.id));
      setAssertResult("Saved runtime plan deleted.");
    }catch(cause){setAssertResult(cause instanceof Error?cause.message:"Could not delete runtime plan.");}
  };
  const findings = useMemo(() => checkDeveloperProject(project), [project]);
  const savedBaseline = useMemo(() => {
    try { return savedCopy ? normalizeDeveloperProject(JSON.parse(savedCopy)) : null; }
    catch { return null; }
  }, [savedCopy]);
  const alert = (message: string, error = false) => setFeedback({ message, error });

  useEffect(() => {
    if (!dirty) return;
    const confirmLeave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [dirty]);

  useEffect(() => {
    if (!selection || selection.file !== file.name) return;
    editorRef.current?.focus();
    editorRef.current?.setSelectionRange(selection.index, selection.index + selection.length);
  }, [selection, file.name]);

  const jumpToMatch = (match: { file: string; index: number; length: number }) => {
    const selectedFile = project.files.find(item => item.name === match.file);
    if (!selectedFile) return;
    setActiveFile(match.file);
    setCursor(editorCursorInfo(selectedFile.content, match.index, match.index + match.length));
    setSelection({ file: match.file, index: match.index, length: match.length });
  };
  const replaceActiveText = (query: string, replacement: string, all: boolean) => {
    try {
      const result = replaceDeveloperFileText(project, file.name, query, replacement, all);
      if (!result.count) { alert("No exact-case matches in the active file."); return; }
      const next = commit(() => result.project);
      if (next) {
        setSelection(null);
        alert("Replaced " + result.count + " occurrence(s) in " + file.name + ". Change checkpoint created; save explicitly to persist.");
      }
    } catch (cause) {
      alert(cause instanceof Error ? cause.message : "Replacement failed.", true);
    }
  };

  const safeTransition = () => !dirty || window.confirm("You have unsaved project changes. Continue and discard them?");
  const applyProject = (next: Project, markSaved = false) => {
    setSymbolResult(null);setSymbolError("");setRuntimeHistory([]);setSuitePlan([]);setSuiteStopOnFailure(false);setAssertElement("result");setAssertKind("exists");setAssertExpected("");
    setProject(next);
    setEditHistory(createDeveloperEditHistory(next.id));
    setActiveFile(next.files[0].name);
    setRenameName("");
    setNewFileName("");
    clearPreviewSession();setPreviewHtml(null);
    setPreviewSource("");
    setCheckpoints([]);
    setSavedCopy(markSaved ? JSON.stringify(next) : "");
    setFeedback(null);
    setQuickOpen("");
    setLineTarget("1");
    setJsValidation(null);
    setJsSource("");
    setPreflight(null);
    setPreflightSource("");
    setCursor(editorCursorInfo(next.files[0].content, 0));
  };
  const update = (fn: (old: Project) => Project) => {
    try {
      const next = fn(project);
      setProject(next);
      setFeedback(null);
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Unable to update file.", true); }
  };
  const commit = (fn: (old: Project) => Project) => {
    try {
      const next = fn(project);
      setCheckpoints((list) => [...list, project].slice(-5));
      setProject(next);
      setEditHistory(createDeveloperEditHistory(next.id));
      setFeedback(null);
      return next;
    } catch (cause) {
      alert(cause instanceof Error ? cause.message : "File operation failed.", true);
      return null;
    }
  };
  const createFile = () => {
    const next = commit((old) => addDeveloperFile(old, newFileName));
    if (!next) return;
    setActiveFile(newFileName);
    setRenameName("");
    setNewFileName("");
  };
  const renameFile = () => {
    const next = commit((old) => renameDeveloperFile(old, file.name, renameName));
    if (!next) return;
    setActiveFile(renameName);
    setRenameName("");
  };
  const deleteFile = () => {
    if (!window.confirm("Delete " + file.name + " from this unsaved project?")) return;
    const next = commit((old) => removeDeveloperFile(old, file.name));
    if (next) setActiveFile(next.files[0].name);
  };
  const save = () => {
    try {
      const next = saveDeveloperProject(saved, project);
      localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(next));
      setSaved(next);
      setSavedCopy(JSON.stringify(project));
      alert("Saved to this browser. No account synchronization or cloud backup.");
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Local storage is unavailable.", true); }
  };
  const removeSaved = (id: string) => {
    if (!window.confirm("Delete this saved browser copy?")) return;
    try {
      const next = saved.filter((item) => item.id !== id);
      localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(next));
      setSaved(next);
      if (project.id === id) setSavedCopy("");
      // Project deletion is independent of runtime-plan cleanup. Do not claim
      // the auxiliary plan was deleted if storage is unavailable.
      try{localStorage.setItem(RUNTIME_PLAN_STORAGE,deleteRuntimePlan(localStorage.getItem(RUNTIME_PLAN_STORAGE)||"[]",id));}catch{alert("Saved project deleted; runtime plan cleanup could not be completed.",true);return;}
      alert("Saved browser copy deleted.");
    } catch { alert("Browser storage unavailable; saved project was not deleted.", true); }
  };
  const start = (kind: Template) => {
    if (!safeTransition()) return;
    applyProject(createDeveloperProject(kind, crypto.randomUUID()));
    if(kind==="react"){setModuleMode(true);setModuleEntry("app.tsx");setPreviewEntry("index.html");}
    alert("Started a new " + kind + " project. Save explicitly to retain it in this browser.");
  };
  const importProject = () => {
    try {
      const next = importDeveloperProject(importText, crypto.randomUUID());
      if (!safeTransition()) return;
      applyProject(next);
      setImportText("");
      alert("Imported an editable project. Preview was not run automatically.");
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Import failed.", true); }
  };
  const runPreview = async () => {
    try {
      const session=crypto.randomUUID();
      const request = ++previewRequest.current;
      const compiler = moduleMode ? await loadPreviewCompiler() : null;
      if (request !== previewRequest.current) return;
      const bundle = compiler ? compiler.compileLocalPreviewBundle(project, selectedModule, compiler.bundledPreviewReact) : null;
      const html = previewDeveloperProject(project, selectedEntry, session,bundle?.script);
      const mapping=bundle?{base:previewScriptBaseLine(previewDeveloperProject(project,selectedEntry,session,"")),lines:bundle.locations}:null;
      clearPreviewSession();consoleSession.current=session;runtimeLocations.current=mapping;
      setPreviewHtml(html);
      setPreviewSource(previewSignature);
      setPreviewRun((n) => n + 1);
      alert("Preview updated in an opaque-origin sandbox. Preview output is not a full security boundary.");
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Unable to preview.", true); }
  };
  const restore = () => {
    const previous = checkpoints.at(-1);
    if (!previous) return;
    setProject(previous);
    setEditHistory(createDeveloperEditHistory(previous.id));
    setActiveFile(previous.files.some((entry) => entry.name === activeFile) ? activeFile : previous.files[0].name);
    setCheckpoints((items) => items.slice(0, -1));
    clearPreviewSession();setPreviewHtml(null);
    alert("Restored the most recent checkpoint. This does not undo every keystroke.");
  };
  const createCheckpoint = () => {
    setCheckpoints((items) => [...items, project].slice(-5));
    alert("Checkpoint captured in memory. It will disappear when you close this page.");
  };

  const selectFile = (name: string) => {
    setLineTarget("1");
    setActiveFile(name);
    setRenameName("");
    setSelection(null);
    setCursor(editorCursorInfo(project.files.find(entry => entry.name === name)?.content || "", 0));
    setQuickOpen("");
  };
  const goToLine = () => {
    try {
      const location = developerLinePosition(file.content, Number(lineTarget));
      jumpToMatch({ file: file.name, index: location.index, length: 0 });
      setCursor(editorCursorInfo(file.content, location.index));
      alert("Moved to " + file.name + ", line " + location.line + ".");
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Line navigation failed.", true); }
  };
  const restoreSavedFile = (filename: string) => {
    if (!savedBaseline || !window.confirm("Restore " + filename + " from the last saved project? A checkpoint will preserve your current working version.")) return;
    const next = commit(old => restoreSavedDeveloperFile(old, savedBaseline, filename));
    if (next) {
      setActiveFile(filename);
      setSelection(null);
      setCursor(editorCursorInfo(next.files.find(entry => entry.name === filename)?.content || "", 0));
      alert("Restored " + filename + " from the last saved browser version. Save explicitly to persist.");
    }
  };
  const importLocalFiles = async (input: HTMLInputElement) => {
    const chosen = Array.from(input.files || []);
    input.value = "";
    if (!chosen.length || importingFiles) return;
    setImportingFiles(true);
    try {
      const loaded = await readDeveloperLocalTextFiles(chosen);
      const result = mergeDeveloperLocalTextFiles(project, loaded, { overwrite: importReplacing });
      if (result.replaced.length && !window.confirm("Replace " + result.replaced.join(", ") + " from your local files? A checkpoint will be created.")) return;
      const next = commit(() => result.project);
      if (next) {
        selectFile(result.selectedName);
        alert("Imported " + result.added.length + " new and " + result.replaced.length + " replaced local text file(s). Preview was not executed; save explicitly.");
      }
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Local text import failed.", true); }
    finally { setImportingFiles(false); }
  };
  const exportStandalonePreview = async () => {
    if (!window.confirm("Export a standalone HTML file containing your project JavaScript? Opening it outside ETERNYX may execute that code. Only open trusted code.")) return;
    try {
      const compiler = moduleMode ? await loadPreviewCompiler() : null;
      const html = compiler
        ? previewDeveloperProject(project, selectedEntry, undefined, compiler.compileLocalPreviewModules(project, selectedModule,compiler.bundledPreviewReact))
        : previewDeveloperProject(project, selectedEntry);
      download("eternyx-standalone-preview.html", html, "text/html;charset=utf-8");
      alert("Exported an offline HTML preview. It is not a deployment, hosted URL, or security certification.");
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Preview export failed.", true); }
  };
  const trackCursor = (target: HTMLTextAreaElement) => {
    setCursor(editorCursorInfo(target.value, target.selectionStart, target.selectionEnd));
  };
  const editTextWithHistory = (content: string) => {
    try {
      const next = editDeveloperWithHistory(editHistory, project, file.name, content);
      setProject(next.project);
      setEditHistory(next.history);
      setFeedback(null);
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Unable to update file.", true); }
  };
  const travelEditorHistory = (direction: "undo" | "redo") => {
    try {
      const next = stepDeveloperEditHistory(editHistory, project, file.name, direction);
      if (!next.changed) return;
      setProject(next.project);
      setEditHistory(next.history);
      setSelection(null);
      setCursor(editorCursorInfo(next.project.files.find(entry => entry.name === file.name)!.content, 0));
      setFeedback(null);
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Editor history unavailable.", true); }
  };
  const handleEditorKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === "z" || key === "y")) {
      event.preventDefault();
      travelEditorHistory(key === "y" || event.shiftKey ? "redo" : "undo");
      return;
    }
    if (event.key !== "Tab") return;
    event.preventDefault();
    const target = event.currentTarget;
    try {
      const next = editorTabChange(file.content, target.selectionStart, target.selectionEnd, event.shiftKey);
      if (next.value === file.content) return;
      editTextWithHistory(next.value);
      setCursor(editorCursorInfo(next.value, next.start, next.end));
      window.requestAnimationFrame(() => editorRef.current?.setSelectionRange(next.start, next.end));
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Unable to indent.", true); }
  };
  const formatSelectedJson = () => {
    if (!file.name.toLowerCase().endsWith(".json")) return;
    try {
      const formatted = formatProjectJson(file.content);
      if (formatted === file.content) { alert("JSON is already formatted."); return; }
      const next = commit((old) => editDeveloperFile(old, file.name, formatted));
      if (next) alert("Formatted the selected JSON file. Restore checkpoint created.");
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Invalid JSON.", true); }
  };
  const cleanWhitespace = () => {
    const normalized = normalizeProjectWhitespace(file.content, { trimTrailing: true });
    if (normalized === file.content) { alert("Line endings and trailing whitespace are already normalized."); return; }
    const next = commit((old) => editDeveloperFile(old, file.name, normalized));
    if (next) alert("Normalized line endings and trailing whitespace. Restore checkpoint created.");
  };
  const duplicateFile = () => {
    try {
      const result = duplicateDeveloperFile(project, file.name);
      const next = commit(() => result.project);
      if (next) selectFile(result.name);
    } catch (cause) { alert(cause instanceof Error ? cause.message : "Could not duplicate file.", true); }
  };
  const validateJs = async () => {
    if (validatingJs) return;
    setValidatingJs(true);
    const source = currentSource;
    try {
      const checked = await validateProjectJavascript(project);
      setJsValidation(checked);
      setJsSource(source);
      alert(checked.issues.length ? "JavaScript parser found " + checked.issues.length + " syntax issue(s)." : "JavaScript parse checks found no syntax errors. Runtime correctness is not verified.");
    } catch { alert("JavaScript parser could not load in this browser.", true); }
    finally { setValidatingJs(false); }
  };
  const handleRecovery = (restored: Project) => {
    applyProject(restored);
    alert("Restored a verified local backup. Save browser copy explicitly to keep this version.");
  };
  const checkPreflight = async () => {
    if (preflightRunning) return;
    const source = currentSource;
    setPreflightRunning(true);
    try {
      const report = await runDeveloperPreflight(project);
      setPreflight(report);
      setPreflightSource(source);
      alert(report.errors ? "Preflight found " + report.errors + " blocking issue(s). This is not a deployment certification." : "Preflight completed with no blocking issues from checked rules. Runtime behavior is still unverified.");
    } catch { alert("Project preflight failed; no result was certified.", true); }
    finally { setPreflightRunning(false); }
  };
  const downloadPreflight = () => {
    if (!preflight || preflightStale) { alert("Rerun preflight on the current project before exporting.", true); return; }
    download("eternyx-preflight-report.json", exportDeveloperPreflight(preflight));
  };
  const exportJsReport = async () => {
    try {
      const report = await exportJavascriptValidationReport(project);
      download("eternyx-js-parse-report.json", report);
      alert("Exported source-free JavaScript parser findings for the current project.");
    } catch { alert("Unable to generate JavaScript parser report.", true); }
  };

  useEffect(() => {
    const onShortcuts = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (!["s", "enter", "p"].includes(key)) return;
      event.preventDefault();
      if (key === "s") save();
      else if (key === "enter") runPreview();
      else quickOpenRef.current?.focus();
    };
    document.addEventListener("keydown", onShortcuts);
    return () => document.removeEventListener("keydown", onShortcuts);
  });

  return <div className="min-h-screen bg-background text-white">
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-16 pt-4 sm:px-6 lg:px-8">
      <Link to="/developer-studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-cyan-300"><ArrowLeft className="h-4 w-4" /> Developer Studio</Link>
      <section className="rounded-3xl border border-violet-400/20 bg-gradient-to-br from-violet-950/70 via-slate-950 to-cyan-950/50 p-6 sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">ETERNYX · Developer Studio</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-5xl">Local Project Lab</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">Edit multi-file HTML, CSS, JavaScript, TypeScript, JSX, TSX, JSON, and text projects. Preview runs only when you click Run. This is an isolated browser learning workbench, not a remote IDE or cloud code execution environment.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-400"><span>Up to 12 files</span><span>·</span><span>Explicit local save</span><span>·</span><span>Versioned JSON export</span><span>·</span><span>No backend required</span></div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-52 flex-1"><Label htmlFor="project-name">Project name</Label><Input id="project-name" maxLength={80}
          value={project.name} onChange={(e) => update((old) => normalizeDeveloperProject({ ...old, name: e.target.value || "Untitled" }))}
          className="mt-2 max-w-xl border-slate-700 bg-slate-950 text-white" /></div>
        <div className="flex flex-wrap items-center gap-2 self-end">
          <span role="status" className={dirty ? "text-xs text-amber-300" : "text-xs text-emerald-300"}>{dirty ? "Unsaved changes" : "Saved locally"}</span>
          <Button type="button" onClick={save}><Save className="mr-2 h-4 w-4" />Save browser copy</Button>
          <Button type="button" variant="outline" onClick={() => download("eternyx-project.json", exportDeveloperProject(project))}><Download className="mr-2 h-4 w-4" />Export project</Button>
          {saved.some(item => item.id === project.id) && <Button asChild variant="outline"><Link to={"/developer-studio/api-workbench?projectId=" + encodeURIComponent(project.id)}>Open project API tests</Link></Button>}
        </div>
      </div>

      {feedback && <p role={feedback.error ? "alert" : "status"} className={"rounded-lg border p-3 text-sm " + (feedback.error ? "border-rose-400/30 text-rose-300" : "border-cyan-400/30 text-cyan-200")}>{feedback.message}</p>}

      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle className="flex items-center gap-2"><FolderOpen className="h-5 w-5 text-cyan-300" />Project files</CardTitle><CardDescription className="text-slate-400">Text files only; no filesystem or remote repository access.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2"><Label htmlFor="project-quick-open">Quick open files (Ctrl+P)</Label>
              <Input ref={quickOpenRef} id="project-quick-open" type="search" value={quickOpen} onChange={e => setQuickOpen(e.target.value.slice(0,80))}
                onKeyDown={e => { if (e.key === "Enter" && fileMatches.length) selectFile(fileMatches[0]); }}
                placeholder="Find filename" className="border-slate-700 bg-slate-950 text-white" /></div>
            <div className="space-y-1" role="group" aria-label="Project files">{project.files.filter(entry => fileMatches.includes(entry.name)).map((entry) =>
              <button type="button" key={entry.name} aria-pressed={file.name === entry.name} onClick={() => selectFile(entry.name)}
                className={"w-full rounded-md border px-3 py-2 text-left font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 " + (entry.name === file.name ? "border-cyan-400/70 bg-cyan-950/60 text-cyan-100" : "border-slate-700 bg-slate-950/40 text-slate-300 hover:border-cyan-500/40")}>{entry.name}</button>)}</div>
            {!fileMatches.length && <p className="text-xs text-slate-400">No filename matches.</p>}
            <p className="text-xs text-slate-400">{project.files.length} / {MAX_PROJECT_FILES} files</p>
            <div className="space-y-2"><Label htmlFor="add-filename">New file name</Label>
              <Input id="add-filename" value={newFileName} maxLength={64} onChange={(e) => setNewFileName(e.target.value)} placeholder="notes.md"
                className="border-slate-700 bg-slate-950 text-white"/>
              <Button variant="outline" size="sm" disabled={!newFileName.trim() || project.files.length >= MAX_PROJECT_FILES} onClick={createFile}><FilePlus2 className="mr-2 h-4 w-4" />Add file</Button></div>
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <Label htmlFor="project-local-file-import">Import local text files</Label>
              <Input id="project-local-file-import" type="file" multiple accept=".html,.css,.js,.ts,.jsx,.tsx,.json,.md,.txt"
                aria-describedby="project-local-file-help" disabled={importingFiles}
                onChange={event => void importLocalFiles(event.currentTarget)}
                className="border-slate-700 bg-slate-950 text-xs text-white file:text-cyan-200" />
              <div className="flex items-start gap-2">
                <Checkbox id="project-local-replace" checked={importReplacing} onCheckedChange={value => setImportReplacing(value === true)}/>
                <Label htmlFor="project-local-replace" className="text-xs leading-5 text-slate-300">Allow replacing files with matching names (asks before overwriting)</Label>
              </div>
              <p id="project-local-file-help" className="text-xs leading-5 text-slate-400">
                UTF-8 text only. One explicit import transaction, max 12 files and 120 KB selected. Invalid, binary, or oversized files reject the entire batch. No network upload or automatic preview.
              </p>
            </div>
            <div className="space-y-2"><Label htmlFor="rename-filename">Rename selected file</Label>
              <Input id="rename-filename" value={renameName} maxLength={64} onChange={(e) => setRenameName(e.target.value)} placeholder={file.name} className="border-slate-700 bg-slate-950 text-white" />
              <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!renameName.trim() || renameName === file.name} onClick={renameFile}>Rename</Button>
                <Button size="sm" variant="destructive" disabled={project.files.length < 2} onClick={deleteFile}><Trash2 className="mr-2 h-4 w-4" />Delete</Button></div></div>
          </CardContent>
        </Card>

        <Card className="min-w-0 border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle>Code editor · {file.name}</CardTitle><CardDescription className="text-slate-400">Plain text editor with explicit local symbol intelligence. Changes remain in memory until you click Save browser copy or Export.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="project-editor">File contents</Label>
            <Textarea id="project-editor" ref={editorRef} value={file.content} onChange={e => editTextWithHistory(e.target.value)}
              onKeyDown={handleEditorKeyDown} onClick={e => trackCursor(e.currentTarget)} onKeyUp={e => trackCursor(e.currentTarget)} onSelect={e => trackCursor(e.currentTarget)}
              spellCheck={false} className="min-h-[420px] max-h-[70vh] overflow-y-auto border-slate-700 bg-slate-950 font-mono text-sm text-slate-100" />
            <section aria-label="Local symbol intelligence" className="rounded-lg border border-slate-700 p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">Code intelligence</h3><Button size="sm" variant="outline" disabled={symbolBusy||!/\.(?:js|jsx|ts|tsx)$/i.test(file.name)} onClick={()=>void inspectSymbol()}>{symbolBusy?"Analyzing symbol…":"Inspect symbol at caret"}</Button></div>
              <p className="text-xs text-slate-400">Place the caret at a symbol or partial identifier. Explicit local suggestions only; no automatic imports, external packages or code execution.</p>
              {symbolError&&<p role="status" className="text-xs text-amber-300">{symbolError}</p>}
              {symbolResult&&(symbolStale?<p className="text-xs text-amber-300">Symbol results are stale. Inspect again.</p>:<>
                {symbolResult.data.hover&&<div className="space-y-1"><p className="font-mono text-xs break-words whitespace-pre-wrap">{symbolResult.data.hover.type}</p><p className="text-xs break-words whitespace-pre-wrap text-slate-400">{symbolResult.data.hover.documentation}</p></div>}
                {symbolResult.data.definitions.map((match,i)=><Button key={i} variant="outline" size="sm" onClick={()=>jumpToMatch(match)}>Open definition: {match.file}</Button>)}
                <div aria-label="Local code completions" className="max-h-40 overflow-auto flex flex-wrap gap-1">{symbolResult.data.completions.map((entry,i)=><Button key={i} size="sm" variant="ghost" onClick={()=>{const editor=editorRef.current;if(!editor||symbolStale||editor.selectionStart!==symbolResult.position||editor.selectionEnd!==symbolResult.position){setSymbolError("Caret moved. Inspect again before applying.");return;}try{const edit=applyLocalCompletion(file.content,entry);editTextWithHistory(edit.value);setSelection({file:file.name,index:edit.caret,length:0});setSymbolResult(null);}catch{setSymbolError("Completion could not be applied.");}}}>{entry.name}<span className="ml-1 text-xs text-slate-400">{entry.kind}</span></Button>)}</div>
                {!symbolResult.data.hover&&!symbolResult.data.definitions.length&&!symbolResult.data.completions.length&&<p className="text-xs text-slate-400">No local symbol information at this position.</p>}
              </>)}
            </section>
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1"><Label htmlFor="editor-goto-line">Go to line</Label>
                <Input id="editor-goto-line" type="number" min={1} max={file.content.split("\n").length}
                  value={lineTarget} onChange={e => setLineTarget(e.target.value.slice(0,7))}
                  onKeyDown={e => { if (e.key === "Enter") goToLine(); }}
                  className="w-24 border-slate-700 bg-slate-950 text-white" /></div>
              <Button variant="outline" size="sm" onClick={goToLine}>Go to line</Button>
              <Button variant="outline" size="sm" disabled={!savedBaseline || !savedBaseline.files.some(f => f.name === file.name && f.content !== file.content)}
                onClick={() => restoreSavedFile(file.name)}>Restore saved file</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Line {cursor.line}, column {cursor.column}</span><span>·</span><span>{cursor.selected} selected</span><span>·</span>
              <span>{file.content.split("\n").length} lines</span><span>·</span><span>{file.content.length} / 20,000 characters</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!editCounts.undo} onClick={() => travelEditorHistory("undo")}>Undo edit ({editCounts.undo})</Button>
              <Button size="sm" variant="outline" disabled={!editCounts.redo} onClick={() => travelEditorHistory("redo")}>Redo edit ({editCounts.redo})</Button>
              <Button size="sm" variant="outline" disabled={project.files.length >= MAX_PROJECT_FILES} onClick={duplicateFile}><Files className="mr-2 h-4 w-4" />Duplicate file</Button>
              <Button size="sm" variant="outline" disabled={!file.name.toLowerCase().endsWith(".json")} onClick={formatSelectedJson}><FileJson className="mr-2 h-4 w-4" />Format JSON</Button>
              <Button size="sm" variant="outline" onClick={cleanWhitespace}><Scissors className="mr-2 h-4 w-4" />Clean whitespace</Button>
              <Button size="sm" variant="outline" onClick={() => { const blob = new Blob([file.content],{ type:"text/plain;charset=utf-8" }); const href = URL.createObjectURL(blob); const a=document.createElement("a"); a.href=href; a.download=file.name; a.click(); URL.revokeObjectURL(href); }}>
                <Download className="mr-2 h-4 w-4" />Download file</Button>
            </div>
            <div className="flex flex-wrap justify-between gap-2"><span className="text-xs text-slate-400">Shortcuts: Ctrl+S save · Ctrl+Enter preview · Ctrl+P quick open · Ctrl+Z undo · Ctrl+Shift+Z / Ctrl+Y redo · Tab / Shift+Tab indent</span>
              <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={createCheckpoint}><Save className="mr-2 h-4 w-4" />Checkpoint</Button>
                <Button size="sm" variant="outline" disabled={checkpoints.length === 0} onClick={restore}><RotateCcw className="mr-2 h-4 w-4" />Restore ({checkpoints.length})</Button></div></div>
          </CardContent>
        </Card>
      </div>

      <ProjectInspectionPanel project={project} baseline={savedBaseline} activeFile={file.name}
        onJump={jumpToMatch} onReplace={replaceActiveText} />
      <ProjectDependencyPanel project={project} baseline={savedBaseline} onJump={jumpToMatch} />
      <ProjectReleaseHandoffPanel project={project} baseline={savedBaseline} onJump={jumpToMatch} />
      <ProjectRevisionReviewPanel project={project} savedBaseline={savedBaseline} onJump={jumpToMatch} onRestore={restoreSavedFile} />
      <ProjectHostedJobPanel key={project.id} project={project} />
      <ProjectPrivateSnapshotPanel project={project} onRestore={(next,expected)=>{if(JSON.stringify(project)!==expected||!safeTransition())return false;applyProject(next);setModuleMode(next.files.some(f=>/\.(?:ts|tsx|jsx)$/i.test(f.name)));return true;}} />
      <ProjectPeerRevisionPanel key={project.id} project={project} baseline={savedBaseline} onApply={(next,expected)=>{if(JSON.stringify(project)!==expected||next.id!==project.id)return false;const applied=commit(()=>next);if(!applied)return false;clearPreviewSession();setPreviewHtml(null);setPreviewSource("");if(!applied.files.some(f=>f.name===activeFile))setActiveFile(applied.files[0].name);return true;}} />
      <ProjectTestSuitePanel key={project.id} project={project} onJump={jumpToMatch} />
      <ProjectRecoveryPanel project={project} dirty={dirty} onRestore={handleRecovery} />
      <Card className="border-slate-800 bg-slate-900/70 text-white">
        <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-cyan-300" />Unified project preflight</CardTitle>
          <CardDescription className="text-slate-400">Check current HTML/JSON structure, known restricted-preview compatibility rules and real JavaScript parser syntax together. Runs only when requested; does not run user code or deploy anything.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={preflightRunning} onClick={() => void checkPreflight()}>{preflightRunning ? "Checking project…" : "Run project preflight"}</Button>
            <Button size="sm" variant="outline" disabled={!preflight || preflightStale || preflightRunning} onClick={downloadPreflight}><Download className="mr-2 h-4 w-4" />Export metadata-only preflight</Button>
            {preflight && !preflightStale && !preflightRunning && <WorkspaceArtifactSave
              source="developer" buildArtifact={()=>exportDeveloperPreflight(preflight)} />}
            {preflightStale && <span role="status" className="text-xs text-amber-200">Project changed. Previous preflight is stale.</span>}
          </div>
          {preflight && <div className="rounded-lg border border-slate-700 p-3 text-sm">
            <p className="font-semibold">{preflight.previewReadiness === "no-blocking-issues-found" && !preflightStale ? "No blocking issues found by these rules" : "Review required or results stale"}</p>
            <p className="mt-1 text-slate-300">{preflight.filesChecked} files checked · {preflight.jsFilesChecked} JavaScript/TypeScript files parsed · {preflight.errors} errors · {preflight.warnings} warnings{preflight.truncated ? " · issues truncated" : ""}</p>
            {preflight.staticFindings.length > 0 && <p className="mt-2 text-xs text-slate-400">Static findings: {preflight.staticFindings.map(issue => issue.rule).slice(0, 10).join(", ")}{preflight.staticFindings.length > 10 ? "…" : ""}</p>}
            {preflight.syntaxFindings.length > 0 && <p className="mt-2 text-xs text-rose-200">JS parse issues: {preflight.syntaxFindings.slice(0, 5).map(issue => issue.file + " line " + issue.line).join("; ")}</p>}
          </div>}
          <p className="text-xs leading-5 text-slate-500">A clean result is limited to checked structural and JavaScript syntax rules. It does not establish deployment readiness, backend integrity, production authorization, browser safety or functional correctness.</p>
        </CardContent>
      </Card>
      <Card className="border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle>TypeScript semantic diagnostics</CardTitle><CardDescription className="text-slate-400">Explicit strict type checking for local .ts and .tsx files with bundled ES2022, DOM and React 18 declarations. Only bundled React and exact local dependencies; no installation, code execution or emission.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={typeBusy||!project.files.some(f=>/\.tsx?$/i.test(f.name))} onClick={()=>void runTypecheck()}>{typeBusy?"Checking types…":"Check TypeScript types"}</Button><Button size="sm" variant="outline" disabled={!typeReport||typeStale||typeBusy} onClick={()=>{if(typeReport&&!typeStale)download("eternyx-typecheck.json",exportProjectTypeReport(typeReport));}}>Export type diagnostics</Button></div>
            {typeReport&&<><p role="status" className="text-xs text-slate-300">{typeStale?"Type diagnostics are stale. Rerun on the current project.":typeReport.filesChecked+" TypeScript files checked · "+typeReport.issues.length+" error(s)"+(typeReport.truncated?" · truncated":"")}</p>
            <div className="max-h-56 space-y-2 overflow-auto" aria-label="TypeScript semantic findings">{typeReport.issues.map((issue,i)=><div key={i} className="text-xs"><button type="button" disabled={typeStale} className="underline text-cyan-300 disabled:opacity-50" onClick={()=>{const target=project.files.find(f=>f.name===issue.file);if(target&&!typeStale)jumpToMatch({file:target.name,index:developerLinePosition(target.content,issue.line,issue.column).index,length:0});}}>{issue.file}:{issue.line}:{issue.column} · TS{issue.code}</button><p className="break-words text-slate-300">{issue.message}</p></div>)}</div></>}
            <p className="text-xs text-slate-400">Local diagnostics are not runtime proof. Export contains locations and codes only, never diagnostic text or source. JavaScript dependencies are inferred, not fully checked.</p>
          </CardContent>
        </Card>
        <Card className="border-slate-800 bg-slate-900/70 text-white">
        <CardHeader><CardTitle className="flex items-center gap-2"><FileCheck2 className="h-5 w-5 text-cyan-300" />JavaScript syntax validation</CardTitle>
          <CardDescription className="text-slate-400">Explicit, local syntax parser checks for .js, .ts, .jsx and .tsx files. No code execution, compilation, type checking or external requests; source text stays in this browser.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={validatingJs} onClick={() => void validateJs()}><ListFilter className="mr-2 h-4 w-4" />{validatingJs ? "Parsing..." : "Validate JS syntax"}</Button>
            <Button size="sm" variant="outline" disabled={validatingJs} onClick={() => void exportJsReport()}><Download className="mr-2 h-4 w-4" />Export parse report</Button>
            {jsStale && <span className="text-xs text-amber-300">Results are stale—project files changed</span>}
          </div>
          {jsValidation && <div className="space-y-2">
            <p className="text-xs text-slate-300">{jsValidation.filesChecked} JavaScript file(s) parsed · {jsValidation.issues.length} issue(s){jsValidation.truncated ? " (limited to 80 issues)" : ""}</p>
            <div className="max-h-40 space-y-2 overflow-auto" aria-label="JavaScript syntax findings">
              {jsValidation.issues.length ? jsValidation.issues.map((item, index) =>
                <p key={index} className="break-all rounded border border-rose-400/30 p-2 text-xs text-rose-200">{item.file}, line {item.line}, col {item.column} · Parser code {item.code}</p>) :
                <p className="text-xs text-emerald-200">No parser syntax issues found. This does not establish runtime correctness or safety.</p>}
            </div>
          </div>}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="min-w-0 border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle className="flex items-center gap-2"><WandSparkles className="h-5 w-5 text-cyan-300" />Run preview</CardTitle><CardDescription className="text-slate-400">Uses the selected HTML page and shared CSS, with classic scripts or a selected module graph. Only Run executes the preview. JSON can be imported locally in module mode; no data files are served as network assets.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={runPreview} disabled={!selectedEntry}><Play className="mr-2 h-4 w-4" />Run preview</Button>
              <Button size="sm" variant="outline" disabled={!selectedEntry} onClick={exportStandalonePreview}><Download className="mr-2 h-4 w-4"/>Export standalone HTML</Button>
              {previewHtml !== null && <Button size="sm" variant="outline" onClick={()=>{clearPreviewSession();setPreviewHtml(null);setPreviewSource("");}}>Stop preview</Button>}
              {previewStale && <span className="text-xs text-amber-300">Preview is older than your current files or selected page</span>}
            </div>
            <div className="space-y-2">
              <label htmlFor="project-preview-entry" className="text-sm font-medium">HTML preview entry</label>
              <select id="project-preview-entry" value={selectedEntry} disabled={!htmlEntries.length} onChange={e=>setPreviewEntry(e.target.value)} className="h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 text-sm text-white">
                {!htmlEntries.length && <option value="">No HTML files</option>}
                {htmlEntries.map(entry=><option key={entry.name} value={entry.name}>{entry.name}</option>)}
              </select>
              <p className="text-xs text-slate-400">Selecting a page does not execute code. Run or export explicitly; shared CSS and classic scripts remain global. Links do not load other project files automatically.</p>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={moduleMode} onChange={e=>setModuleMode(e.target.checked)}/>Local JavaScript module mode</label>
              {moduleMode && <><label htmlFor="project-module-entry" className="text-sm">JavaScript / TypeScript / JSX / TSX entry</label><select id="project-module-entry" value={selectedModule} onChange={e=>setModuleEntry(e.target.value)} className="h-10 w-full rounded-md bg-slate-950 border border-slate-700 px-3 text-white">{!jsEntries.length&&<option value="">No JavaScript or TypeScript files</option>}{jsEntries.map(entry=><option key={entry.name} value={entry.name}>{entry.name}</option>)}</select></>}
              <p className="text-xs text-slate-400">Module mode transpiles .js, .ts, .jsx and .tsx entries. JSX requires an explicit React import; react and react-dom/client are bundled locally. Semantic checking covers .ts and .tsx files with React declarations; JavaScript and JSX are inferred, not fully checked. Declaration files are not runtime inputs. Use a default import such as import config from './config.json' for local JSON data. No other packages, dynamic imports, cycles or top-level await. Classic mode remains the default. Inline HTML scripts still run as before.</p>
            </div>
            <div role="group" aria-label="Preview viewport widths" className="flex flex-wrap gap-2">
              {PREVIEW_VIEWPORTS.map(view => <button key={view.id} type="button" aria-pressed={previewMode === view.id}
                onClick={() => setPreviewMode(view.id)}
                className={"rounded-md border px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 " +
                  (previewMode === view.id ? "border-cyan-400 bg-cyan-950 text-cyan-100" : "border-slate-700 text-slate-300")}>{view.label}</button>)}
            </div>
            <p className="text-xs text-slate-400">Preview size: {previewMode === "fluid" ? "container width" : developerPreviewWidth(previewMode) + "px"}; larger widths scroll horizontally on narrow screens.</p>
            <div ref={previewScroller} aria-label="Preview scroll area" className="w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-slate-700 bg-white">
              {previewHtml ? <iframe key={previewRun} title="Isolated project preview" srcDoc={previewHtml} ref={previewFrame}
                sandbox="allow-scripts" referrerPolicy="no-referrer" style={{width: previewMode === "fluid" ? "100%" : developerPreviewWidth(previewMode) + "px"}}
                className="block h-[350px] min-w-0 max-w-none border-0 transition-none" /> :
                <div className="flex h-[350px] items-center justify-center text-sm text-slate-600">Select Run preview to render this project</div>}
            </div>
            <section aria-label="Runtime DOM assertion" className="space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-3">
              <h3 className="text-sm font-semibold">Runtime DOM assertion</h3>
              <p className="text-xs text-slate-400">Check or interact with an element in the running preview by exact ID. Clicks and input events are synthetic; use only disposable test values. Supports non-submit buttons and text inputs/textarea only. Results are untrusted, memory-only observations. Maximum 10 steps per run.</p>
              <label htmlFor="runtime-assert-id" className="text-xs">Element ID (without #)</label>
              <Input id="runtime-assert-id" value={assertElement} maxLength={64} disabled={assertBusy} onChange={e=>{setAssertElement(e.target.value);setAssertResult("");}}/>
              <label htmlFor="runtime-assert-kind" className="text-xs">Assertion</label>
              <select id="runtime-assert-kind" value={assertKind} disabled={assertBusy} onChange={e=>{setAssertKind(e.target.value);setAssertResult("");}} className="h-10 w-full rounded border border-slate-700 bg-slate-950 px-3 text-sm">
                <option value="exists">Element exists</option><option value="text-equals">Exact text content</option><option value="click-button">Click non-submit button</option><option value="set-text">Set text field</option><option value="value-equals">Exact field value</option>
              </select>
              {["text-equals","set-text","value-equals"].includes(assertKind)&&<><label htmlFor="runtime-assert-expected" className="text-xs">{assertKind==="set-text"?"Synthetic test value":"Expected text"}</label><Input id="runtime-assert-expected" maxLength={300} value={assertExpected} disabled={assertBusy} onChange={e=>{setAssertExpected(e.target.value);setAssertResult("");}}/></>}
              <Button size="sm" variant="outline" disabled={!previewHtml||previewStale||assertBusy||suiteBusy||assertionCount.current>=RUNTIME_ASSERTION_LIMIT} onClick={runDomAssertion}>{assertBusy?"Checking…":"Check running preview"}</Button>
              <p className="text-xs text-slate-400" role="status">{previewStale?"Run the current preview again before checking.":assertResult? "Runtime assertion: "+assertResult:assertionCount.current>=RUNTIME_ASSERTION_LIMIT?"Run preview again to reset check limit.":"No assertion result."}</p>
            </section>
            <section aria-label="Runtime assertion suite" className="space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-3">
              <h3 className="text-sm font-semibold">Runtime assertion suite</h3>
              <p className="text-xs text-slate-400">Queue the check or interaction above. Run sequentially against the current preview. Actions can change preview state; start a new preview for a clean rerun. Shares the ten-check per-run budget. Working values and results stay in memory. Save only step IDs, kinds and stop-on-failure setting in this browser; never use secret IDs.</p>
              <Button size="sm" variant="outline" disabled={suiteBusy||suitePlan.length>=RUNTIME_ASSERTION_LIMIT} onClick={()=>{try{const [next]=validateRuntimeSuite([{element:assertElement,kind:assertKind,expected:assertExpected}]);setSuitePlan(rows=>[...rows,next]);setSuiteResults([]);setSuiteComplete(false);}catch(cause){setAssertResult(cause instanceof Error?cause.message:"Invalid check");}}}>Queue runtime check</Button>
              <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={suiteBusy||assertBusy||!suitePlan.length||!saved.some(item=>item.id===project.id)} onClick={persistRuntimePlan}>Save runtime plan structure</Button><Button size="sm" variant="outline" disabled={suiteBusy||assertBusy} onClick={restoreRuntimePlan}>Load saved runtime plan</Button><Button size="sm" variant="outline" disabled={suiteBusy||assertBusy} onClick={removeRuntimePlan}>Delete saved runtime plan</Button></div>
              <p className="text-xs text-slate-400">Save the project browser copy first. Storage is device-local, not account-private. Restored value steps must be filled again.</p>
              {suitePlan.map((check,i)=><div key={i} className="flex flex-wrap items-center gap-2 text-xs"><span>{i+1}. {check.element} · {check.kind}</span><span>{suiteResults[i]?.status||"not run"}</span>{runtimeStepNeedsValue(check.kind)&&<><Input aria-label={"Restore test value for step "+(i+1)} maxLength={300} placeholder="Re-enter omitted value" disabled={suiteBusy} value={check.expected??""} onChange={e=>{const value=e.target.value;setSuitePlan(rows=>rows.map((row,j)=>j===i?{...row,expected:value}:row));setSuiteResults([]);setSuiteComplete(false);}}/><Button size="sm" variant="ghost" disabled={suiteBusy} onClick={()=>{setSuitePlan(rows=>rows.map((row,j)=>j===i?{...row,expected:""}:row));setSuiteResults([]);setSuiteComplete(false);}}>Use empty value for step {i+1}</Button>{check.expected===null&&<span>Value required</span>}</>}<Button size="sm" variant="ghost" disabled={suiteBusy} onClick={()=>{setSuitePlan(rows=>rows.filter((_,j)=>i!==j));setSuiteResults([]);setSuiteComplete(false);}}>Remove runtime check {i+1}</Button></div>)}
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={suiteStopOnFailure} disabled={suiteBusy} onChange={e=>setSuiteStopOnFailure(e.target.checked)}/>Stop suite on first failure</label>
              <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!previewHtml||previewStale||assertBusy||suiteBusy||!suitePlan.length||suitePlan.some(row=>row.expected===null)||suitePlan.length>RUNTIME_ASSERTION_LIMIT-assertionCount.current} onClick={startRuntimeSuite}>Run runtime suite</Button>{suiteBusy&&<Button size="sm" variant="outline" onClick={cancelSuite}>Cancel runtime suite</Button>}<Button size="sm" variant="outline" disabled={!suiteComplete||previewStale||suiteBusy} onClick={()=>download("eternyx-runtime-suite.json",exportRuntimeSuiteReport(suiteResults))}>Export runtime results</Button></div>
              <p className="text-xs text-slate-400" role="status">{suiteBusy?"Running sequential checks…":suiteComplete?"Suite finished. "+suiteResults.filter(row=>row.status==="passed").length+" passed of "+suitePlan.length:suiteResults.length?"Partial results; export disabled.":"No completed suite."} Remaining preview checks: {RUNTIME_ASSERTION_LIMIT-assertionCount.current}.</p>
            </section>
            <section aria-label="Runtime regression history" className="space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-3">
              <div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-semibold">Runtime regression history</h3><Button size="sm" variant="outline" disabled={!runtimeHistory.length||suiteBusy} onClick={()=>setRuntimeHistory([])}>Clear runtime history</Button></div>
              <p className="text-xs text-slate-400">Last ten finished suites in this visit only. Changing project, entry, test plan, test values or stop policy clears history. Source edits may be compared; rerun the preview before testing. Synthetic, user-controlled observations are not production evidence.</p>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <span>Runs: {runtimeTrend.runs}</span><span>Definitive pass rate: {runtimeTrend.passRate===null?"—":runtimeTrend.passRate+"%"}</span><span>Latest regressions: {runtimeTrend.comparable?runtimeTrend.regressions:"—"}</span><span>Latest recoveries: {runtimeTrend.comparable?runtimeTrend.recoveries:"—"}</span>
              </div>
              <p className="text-xs text-slate-400">Only definite pass/failure outcomes count; timeout, unavailable and skipped steps are excluded. Compare adjacent runs by step order.</p>
              {runtimeHistory.map((run,i)=><div key={i} className="rounded border border-slate-800 p-2 text-xs"><span>{i===0?"Latest":"Previous "+i} · {new Date(run.finishedAt).toLocaleTimeString()} · {run.durationMs} ms</span><div className="flex flex-wrap gap-2">{run.checks.map((row,j)=><span key={j}>{j+1}. {row.status}</span>)}</div></div>)}
              {!runtimeHistory.length&&<p className="text-xs text-slate-500">No comparable runtime history yet.</p>}
            </section>
            <section aria-label="Preview debugging console" className="space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Runtime console</h3><Button size="sm" variant="outline" onClick={()=>setPreviewLogs([])}>Clear console</Button></div>
              <p className="text-xs text-slate-400">Untrusted preview output, memory only. First 100 messages per run, up to 500 characters each. Objects are not expanded. Error locations are untrusted browser diagnostics; source links are available only for unambiguous module lines in the current preview. Clear does not reset the run limit. Never log secrets.</p>
              <div className="max-h-56 overflow-auto space-y-1 font-mono text-xs" aria-label="Runtime messages">{previewLogs.length?previewLogs.map((row,i)=><p key={i} className="break-words whitespace-pre-wrap"><span className="text-cyan-300">[{row.level}]</span> {row.text}{row.source ? <button type="button" disabled={previewStale} className="ml-2 underline text-cyan-300 disabled:opacity-50" onClick={()=>{const target=project.files.find(f=>f.name===row.source?.file);if(target&&row.source&&!previewStale)jumpToMatch({file:target.name,index:developerLinePosition(target.content,row.source.line).index,length:0});}}>{row.source.file}:{row.source.line}</button> : row.location ? <span className="ml-2 text-slate-400">Preview line {row.location.line}:{row.location.column}</span> : null}</p>):<p className="text-slate-500">No runtime messages.</p>}</div>
            </section>
            <p className="text-xs leading-5 text-amber-200"><ShieldCheck className="mr-1 inline h-4 w-4" />Sandboxed opaque-origin frame with restrictive CSP. External requests, forms, and subresources are blocked by preview policy; browser navigation behavior varies. Never run untrusted code or paste secrets. This is not a VM or production security guarantee.</p>
          </CardContent>
        </Card>
        <Card className="border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-cyan-300" />Project checks</CardTitle><CardDescription className="text-slate-400">Real project-shape and JSON syntax checks only. These checks do not compile JavaScript or certify code safety.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {findings.length === 0 ? <p className="rounded-lg border border-emerald-500/20 p-4 text-sm text-emerald-200">File structure and JSON syntax checks passed. No runtime correctness or security guarantee.</p> :
              <ul className="space-y-2">{findings.map((finding, index) => <li key={index} className={"rounded-lg border p-3 text-sm " + (finding.level === "error" ? "border-rose-500/30 text-rose-200" : "border-amber-500/30 text-amber-200")}>{finding.message}</li>)}</ul>}
            <p className="text-xs text-slate-400">Project snapshots store up to five in-memory checkpoints. They are not automatic version control and disappear on refresh.</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle>New project templates</CardTitle><CardDescription className="text-slate-400">Create a starter, landing page, or blank HTML project. Unsaved edits are confirmed before replacement.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">{(["starter", "landing", "react", "blank"] as Template[]).map((kind) =>
            <Button variant="outline" key={kind} onClick={() => start(kind)}>{kind === "starter" ? "Interactive starter" : kind === "landing" ? "Landing page" : kind === "react" ? "React TypeScript starter" : "Blank"}</Button>)}</CardContent>
        </Card>
        <Card className="border-slate-800 bg-slate-900/70 text-white">
          <CardHeader><CardTitle>Saved on this browser</CardTitle><CardDescription className="text-slate-400">Maximum {MAX_SAVED_PROJECTS} projects. Saving stores full source code in localStorage on this device, not in ETERNYX Workspace or cloud. Do not save secrets.</CardDescription></CardHeader>
          <CardContent className="space-y-2">{saved.length === 0 ? <p className="text-sm text-slate-400">No saved projects yet.</p> : saved.map((item) =>
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 p-3">
              <div className="min-w-0"><p className="break-words text-sm font-semibold">{item.name}</p><p className="text-xs text-slate-400">{item.files.length} files</p></div>
              <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => { if (safeTransition()) applyProject(item, true); }}>Open</Button>
                <Button size="sm" variant="ghost" aria-label={"Delete saved " + item.name} onClick={() => removeSaved(item.id)}><Trash2 className="h-4 w-4" /></Button></div>
            </div>)}</CardContent>
        </Card>
      </div>

      <Card className="border-slate-800 bg-slate-900/70 text-white">
        <CardHeader><CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5 text-cyan-300" />Import portable project JSON</CardTitle>
          <CardDescription className="text-slate-400">Only the ETERNYX project JSON schema is accepted (up to 160 KB). Import never executes code or automatically saves a project.</CardDescription></CardHeader>
        <CardContent className="space-y-3"><Label htmlFor="project-import">Paste previously exported project JSON</Label>
          <Textarea id="project-import" value={importText} onChange={(e) => setImportText(e.target.value.slice(0, 160001))}
            placeholder='{"schema":"eternyx-developer-project-v1","name":"Demo","files":[{"name":"index.html","content":"..."}]}' spellCheck={false}
            className="min-h-32 border-slate-700 bg-slate-950 font-mono text-xs text-slate-100" />
          <Button variant="outline" disabled={!importText.trim()} onClick={importProject}><Upload className="mr-2 h-4 w-4" />Import project</Button>
          <p className="text-xs text-slate-400">Export includes complete source code. Check files for API keys and personal data before sharing. No GitHub, deployment, or filesystem writes are performed.</p>
        </CardContent>
      </Card>
    </div>
  </div>;
}
