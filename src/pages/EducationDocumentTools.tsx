import { useCallback, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Combine, FileImage, FileText, FileType2, Images,
  Layers, ListOrdered, Loader2, RotateCw, Scissors, ShieldCheck, Sparkles,
  Trash2, Hash, Wand2, Download, Upload, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  addPageNumbers, assertWithinSizeBudget, deletePages, docxToHtml, downloadBlob,
  downloadZip, extractPages, formatBytes, imagesToPdf, mergePdfs, parsePageSpec,
  pdfToImages, pdfToText, readPageCount, reorderPages, rotatePages, splitToPages,
  type PdfFile,
} from "@/lib/pdf/pdfTools";

type ToolId =
  | "merge" | "split" | "extract" | "delete" | "rotate" | "reorder"
  | "numbers" | "pdf-to-jpg" | "jpg-to-pdf" | "word-to-pdf" | "pdf-to-text";

type ToolMeta = {
  id: ToolId;
  title: string;
  blurb: string;
  icon: typeof Combine;
  group: "Organize" | "Convert" | "Extract";
};

const TOOLS: ToolMeta[] = [
  { id: "merge", title: "Merge PDF", blurb: "Combine several PDFs into one tidy document.", icon: Combine, group: "Organize" },
  { id: "split", title: "Split PDF", blurb: "Break one PDF into separate single-page files.", icon: Scissors, group: "Organize" },
  { id: "extract", title: "Extract pages", blurb: "Keep only the pages you choose.", icon: Layers, group: "Organize" },
  { id: "delete", title: "Delete pages", blurb: "Remove unwanted pages from a PDF.", icon: Trash2, group: "Organize" },
  { id: "rotate", title: "Rotate pages", blurb: "Turn pages 90°, 180° or 270°.", icon: RotateCw, group: "Organize" },
  { id: "reorder", title: "Reorder pages", blurb: "Rearrange pages into a new order.", icon: ListOrdered, group: "Organize" },
  { id: "numbers", title: "Add page numbers", blurb: "Stamp a clean footer on every page.", icon: Hash, group: "Organize" },
  { id: "pdf-to-jpg", title: "PDF to JPG", blurb: "Turn each page into a sharp image.", icon: FileImage, group: "Convert" },
  { id: "jpg-to-pdf", title: "JPG to PDF", blurb: "Build a PDF from your images.", icon: Images, group: "Convert" },
  { id: "word-to-pdf", title: "Word to PDF", blurb: "Convert .docx documents to PDF.", icon: FileType2, group: "Convert" },
  { id: "pdf-to-text", title: "PDF to text", blurb: "Pull readable text out of a PDF.", icon: FileText, group: "Extract" },
];

const GROUP_ORDER: ToolMeta["group"][] = ["Organize", "Convert", "Extract"];

function fileToBytes(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsArrayBuffer(file);
  });
}

function baseName(name: string) {
  return name.replace(/\.[^.]+$/, "") || "document";
}

function DropZone({
  accept, multiple, label, hint, onFiles,
}: {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const pick = (list: FileList | null) => {
    if (!list?.length) return;
    onFiles(Array.from(list));
  };
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
      }}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        pick(event.dataTransfer.files);
      }}
      className={
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 " +
        (dragging
          ? "border-primary/70 bg-primary/10"
          : "border-border bg-card/40 hover:border-primary/50 hover:bg-primary/5")
      }
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Upload aria-hidden="true" className="h-6 w-6" />
      </span>
      <span className="text-sm font-semibold text-foreground">{label}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(event) => { pick(event.target.files); event.currentTarget.value = ""; }}
      />
    </div>
  );
}

function ToolShell({ meta, onBack, children }: { meta: ToolMeta; onBack: () => void; children: React.ReactNode }) {
  const Icon = meta.icon;
  return (
    <section className="rounded-3xl border border-border bg-card/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/30 to-accent/20 text-primary">
            <Icon aria-hidden="true" className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-foreground">{meta.title}</h2>
            <p className="text-sm text-muted-foreground">{meta.blurb}</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onBack} className="shrink-0">
          <ArrowLeft aria-hidden="true" className="mr-1 h-4 w-4" /> All tools
        </Button>
      </div>
      <div className="mt-6 space-y-5">{children}</div>
    </section>
  );
}

function Status({ busy, error, done }: { busy: boolean; error: string; done: string }) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (busy) {
    return (
      <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> Working locally in your browser…
      </div>
    );
  }
  if (done) {
    return (
      <Alert className="border-emerald-500/30 bg-emerald-500/10">
        <AlertDescription className="text-emerald-200">{done}</AlertDescription>
      </Alert>
    );
  }
  return null;
}

function usePdfWork() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const run = useCallback(async (task: () => Promise<string | void>) => {
    setBusy(true); setError(""); setDone("");
    try {
      const message = await task();
      setDone(typeof message === "string" ? message : "Done.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, done, run, setError, setDone };
}

function MergeTool() {
  const [files, setFiles] = useState<File[]>([]);
  const work = usePdfWork();
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return (
    <>
      <DropZone
        accept="application/pdf,.pdf"
        multiple
        label="Drop PDFs here or click to browse"
        hint="Two or more PDFs. They merge in the order shown."
        onFiles={(incoming) => setFiles((prev) => [...prev, ...incoming.filter((f) => /pdf$/i.test(f.name) || f.type === "application/pdf")])}
      />
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{index + 1}</span>
                <span className="truncate text-foreground">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size)}</span>
              </span>
              <button type="button" aria-label={`Remove ${file.name}`} className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={files.length < 2 || work.busy}
          onClick={() => work.run(async () => {
            assertWithinSizeBudget(files);
            const payload: PdfFile[] = await Promise.all(files.map(async (file) => ({ name: file.name, bytes: await fileToBytes(file) })));
            const bytes = await mergePdfs(payload);
            downloadBlob(bytes, "eternyx-merged.pdf");
            return `Merged ${files.length} PDFs into one document.`;
          })}
        >
          {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Combine className="mr-2 h-4 w-4" />}
          Merge {files.length > 1 ? `${files.length} PDFs` : "PDFs"}
        </Button>
        {files.length > 0 && <span className="text-xs text-muted-foreground">{formatBytes(total)} total</span>}
      </div>
      <Status busy={work.busy} error={work.error} done={work.done} />
    </>
  );
}

function SinglePdfTool({ tool }: { tool: ToolMeta }) {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [spec, setSpec] = useState("");
  const [angle, setAngle] = useState<"90" | "180" | "270">("90");
  const [order, setOrder] = useState("");
  const work = usePdfWork();

  const load = async (incoming: File[]) => {
    const next = incoming[0];
    if (!next) return;
    setFile(next); setSpec(""); setOrder(""); setPageCount(0); work.setError("");
    try {
      const count = await readPageCount({ name: next.name, bytes: await fileToBytes(next) });
      setPageCount(count);
      setOrder(Array.from({ length: count }, (_, i) => i + 1).join(", "));
    } catch (caught) {
      work.setError(caught instanceof Error ? caught.message : "Could not read this PDF.");
    }
  };

  const bytesOf = async (): Promise<PdfFile> => ({ name: file!.name, bytes: await fileToBytes(file!) });

  const renderControls = () => {
    switch (tool.id) {
      case "split":
        return (
          <Button disabled={!file || work.busy} onClick={() => work.run(async () => {
            const parts = await splitToPages(await bytesOf());
            const entries = await Promise.all(parts.map(async (part) => ({
              name: `${baseName(file!.name)}-page-${String(part.page).padStart(2, "0")}.pdf`,
              data: part.bytes,
            })));
            downloadZip(entries, `${baseName(file!.name)}-split.zip`);
            return `Split into ${parts.length} single-page PDFs (downloaded as a ZIP).`;
          })}>
            {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Scissors className="mr-2 h-4 w-4" />}
            Split into {pageCount || "…"} pages
          </Button>
        );
      case "extract":
      case "delete":
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="page-spec">{tool.id === "extract" ? "Pages to keep" : "Pages to remove"}</Label>
              <Input id="page-spec" value={spec} onChange={(event) => setSpec(event.target.value)} placeholder="e.g. 1-3, 5, 8" />
              <p className="text-xs text-muted-foreground">Use ranges and commas. This PDF has {pageCount || "…"} page(s).</p>
            </div>
            <Button disabled={!file || !spec.trim() || work.busy} onClick={() => work.run(async () => {
              const indices = parsePageSpec(spec, pageCount);
              if (!indices.length) throw new Error("Enter at least one page.");
              const bytes = tool.id === "extract"
                ? await extractPages(await bytesOf(), indices)
                : await deletePages(await bytesOf(), indices);
              downloadBlob(bytes, `${baseName(file!.name)}-${tool.id === "extract" ? "extracted" : "trimmed"}.pdf`);
              return tool.id === "extract" ? `Kept ${indices.length} page(s).` : `Removed ${indices.length} page(s).`;
            })}>
              {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : tool.id === "extract" ? <Layers className="mr-2 h-4 w-4" /> : <Trash2 className="mr-2 h-4 w-4" />}
              {tool.id === "extract" ? "Extract pages" : "Delete pages"}
            </Button>
          </div>
        );
      case "rotate":
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label>Rotation</Label>
                <Select value={angle} onValueChange={(value) => setAngle(value as typeof angle)}>
                  <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="90">90° clockwise</SelectItem>
                    <SelectItem value="180">180°</SelectItem>
                    <SelectItem value="270">270° clockwise</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rotate-spec">Pages (blank = all)</Label>
                <Input id="rotate-spec" className="w-44" value={spec} onChange={(event) => setSpec(event.target.value)} placeholder="all pages" />
              </div>
            </div>
            <Button disabled={!file || work.busy} onClick={() => work.run(async () => {
              const indices = spec.trim() ? parsePageSpec(spec, pageCount) : [];
              const bytes = await rotatePages(await bytesOf(), indices, Number(angle) as 90 | 180 | 270);
              downloadBlob(bytes, `${baseName(file!.name)}-rotated.pdf`);
              return `Rotated ${indices.length || pageCount} page(s) by ${angle}°.`;
            })}>
              {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCw className="mr-2 h-4 w-4" />}
              Rotate pages
            </Button>
          </div>
        );
      case "reorder":
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="order-spec">New page order</Label>
              <Input id="order-spec" value={order} onChange={(event) => setOrder(event.target.value)} placeholder="e.g. 3, 1, 2" />
              <p className="text-xs text-muted-foreground">List every page once, in the order you want. This PDF has {pageCount || "…"} page(s).</p>
            </div>
            <Button disabled={!file || !order.trim() || work.busy} onClick={() => work.run(async () => {
              const parts = order.split(",").map((value) => value.trim()).filter(Boolean).map(Number);
              if (parts.some((n) => !Number.isInteger(n))) throw new Error("Use whole page numbers only.");
              const bytes = await reorderPages(await bytesOf(), parts.map((n) => n - 1));
              downloadBlob(bytes, `${baseName(file!.name)}-reordered.pdf`);
              return "Pages reordered.";
            })}>
              {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ListOrdered className="mr-2 h-4 w-4" />}
              Apply new order
            </Button>
          </div>
        );
      case "numbers":
        return (
          <Button disabled={!file || work.busy} onClick={() => work.run(async () => {
            const bytes = await addPageNumbers(await bytesOf());
            downloadBlob(bytes, `${baseName(file!.name)}-numbered.pdf`);
            return "Added page numbers to every page.";
          })}>
            {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Hash className="mr-2 h-4 w-4" />}
            Add page numbers
          </Button>
        );
      case "pdf-to-jpg":
        return (
          <Button disabled={!file || work.busy} onClick={() => work.run(async () => {
            const images = await pdfToImages(await fileToBytes(file!), { scale: 2, format: "jpeg", quality: 0.92 });
            const entries = await Promise.all(images.map(async (image) => ({
              name: `${baseName(file!.name)}-page-${String(image.page).padStart(2, "0")}.jpg`,
              data: new Uint8Array(await image.blob.arrayBuffer()),
            })));
            downloadZip(entries, `${baseName(file!.name)}-images.zip`);
            return `Exported ${images.length} image(s) (downloaded as a ZIP).`;
          })}>
            {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileImage className="mr-2 h-4 w-4" />}
            Export {pageCount || "…"} page(s) as JPG
          </Button>
        );
      case "pdf-to-text":
        return (
          <Button disabled={!file || work.busy} onClick={() => work.run(async () => {
            const text = await pdfToText(await fileToBytes(file!));
            downloadBlob(new Blob([text], { type: "text/plain" }), `${baseName(file!.name)}.txt`, "text/plain");
            return "Extracted text downloaded.";
          })}>
            {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
            Extract text
          </Button>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <DropZone accept="application/pdf,.pdf" label="Drop a PDF here or click to browse" hint="Your file stays on this device." onFiles={load} />
      {file && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
            <span className="truncate text-foreground">{file.name}</span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{pageCount ? `${pageCount} page(s) · ` : ""}{formatBytes(file.size)}</span>
        </div>
      )}
      {renderControls()}
      <Status busy={work.busy} error={work.error} done={work.done} />
    </>
  );
}

function ImagesToPdfTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pageSize, setPageSize] = useState<"fit" | "a4">("a4");
  const work = usePdfWork();
  return (
    <>
      <DropZone accept="image/jpeg,image/png,.jpg,.jpeg,.png" multiple label="Drop images here or click to browse" hint="JPG or PNG. Each image becomes a page." onFiles={(incoming) => setFiles((prev) => [...prev, ...incoming.filter((f) => /jpe?g|png/i.test(f.name) || /^image\/(jpeg|png)$/.test(f.type))])} />
      {files.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/40 px-3 py-2 text-xs">
              <span className="truncate text-foreground">{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive" onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label>Page size</Label>
          <Select value={pageSize} onValueChange={(value) => setPageSize(value as typeof pageSize)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="a4">A4 (fits image)</SelectItem>
              <SelectItem value="fit">Fit to image</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button disabled={!files.length || work.busy} onClick={() => work.run(async () => {
          assertWithinSizeBudget(files);
          const payload = await Promise.all(files.map(async (file) => ({ name: file.name, bytes: await fileToBytes(file), type: file.type })));
          const bytes = await imagesToPdf(payload, { pageSize, margin: 24 });
          downloadBlob(bytes, "eternyx-images.pdf");
          return `Created a PDF from ${files.length} image(s).`;
        })}>
          {work.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Images className="mr-2 h-4 w-4" />}
          Build PDF
        </Button>
      </div>
      <Status busy={work.busy} error={work.error} done={work.done} />
    </>
  );
}

function WordToPdfTool() {
  const [file, setFile] = useState<File | null>(null);
  const [html, setHtml] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const work = usePdfWork();

  const printPdf = () => {
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc) { work.setError("Could not open the print view."); frame.remove(); return; }
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${file ? baseName(file.name) : "document"}</title><style>
      @page { margin: 18mm; }
      body { font-family: Georgia, 'Times New Roman', serif; color: #111; line-height: 1.55; font-size: 12pt; }
      h1,h2,h3 { font-family: Arial, Helvetica, sans-serif; line-height: 1.25; }
      table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #ccc; padding: 6px; }
      img { max-width: 100%; }
    </style></head><body>${html}</body></html>`);
    doc.close();
    const finish = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 1000);
    };
    if (frame.contentWindow?.document.readyState === "complete") setTimeout(finish, 150);
    else frame.onload = () => setTimeout(finish, 150);
  };

  return (
    <>
      <DropZone accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" label="Drop a .docx file or click to browse" hint="Word .docx only. Converted locally, nothing uploaded." onFiles={(incoming) => {
        const next = incoming[0];
        if (!next) return;
        setFile(next); setHtml(""); setMessages([]); work.setError(""); work.setDone("");
        work.run(async () => {
          const result = await docxToHtml({ bytes: await fileToBytes(next) });
          setHtml(result.html); setMessages(result.messages);
          return `Converted "${next.name}". Review, then save as PDF.`;
        });
      }} />
      {file && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <FileType2 aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
            <span className="truncate text-foreground">{file.name}</span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size)}</span>
        </div>
      )}
      {html && (
        <>
          <div className="max-h-72 overflow-auto rounded-xl border border-border bg-white p-4 text-slate-900" dangerouslySetInnerHTML={{ __html: html }} />
          {messages.length > 0 && <p className="text-xs text-amber-300">Some formatting may be simplified. {messages.length} note(s).</p>}
          <div className="flex flex-wrap gap-3">
            <Button onClick={printPdf}>
              <Download className="mr-2 h-4 w-4" /> Save as PDF
            </Button>
            <Button variant="outline" onClick={() => downloadBlob(new Blob([html], { type: "text/html" }), `${baseName(file!.name)}.html`, "text/html")}>
              Download HTML
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">In the print dialog, choose “Save as PDF” as the destination to download your PDF.</p>
        </>
      )}
      <Status busy={work.busy} error={work.error} done={work.done} />
    </>
  );
}

export default function EducationDocumentTools() {
  const [active, setActive] = useState<ToolId | null>(null);
  const meta = useMemo(() => TOOLS.find((tool) => tool.id === active) ?? null, [active]);

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/15 via-card to-accent/10 p-6 backdrop-blur-xl sm:p-10">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative flex items-center gap-3 text-primary">
            <Wand2 aria-hidden="true" className="h-7 w-7" />
            <span className="text-xs font-bold uppercase tracking-[0.2em]">ETERNYX Document Studio</span>
          </div>
          <h1 className="relative mt-4 text-3xl font-black tracking-tight sm:text-5xl">PDF &amp; document tools</h1>
          <p className="relative mt-4 max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">
            Merge, split, convert and clean up PDFs and Word files. Everything runs privately in your browser —
            no uploads, no account, no credits. Your documents never leave this device.
          </p>
          <div className="relative mt-5 flex flex-wrap gap-2">
            <Badge variant="outline" className="border-primary/30 text-primary"><ShieldCheck className="mr-1 h-3.5 w-3.5" /> 100% on-device</Badge>
            <Badge variant="outline" className="border-primary/30 text-primary"><Sparkles className="mr-1 h-3.5 w-3.5" /> No sign-in required</Badge>
          </div>
        </header>

        {!meta && (
          <div className="space-y-8">
            {GROUP_ORDER.map((group) => {
              const tools = TOOLS.filter((tool) => tool.group === group);
              if (!tools.length) return null;
              return (
                <section key={group} aria-label={group} className="space-y-3">
                  <h2 className="text-sm font-bold uppercase tracking-[0.18em] text-muted-foreground">{group}</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {tools.map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => setActive(tool.id)}
                          className="group flex items-start gap-3 rounded-2xl border border-border bg-card/60 p-4 text-left backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-card/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                        >
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 to-accent/15 text-primary transition-colors group-hover:from-primary/35">
                            <Icon aria-hidden="true" className="h-5 w-5" />
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1 text-sm font-semibold text-foreground">{tool.title}
                              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                            </span>
                            <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{tool.blurb}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/50 p-4">
              <p className="text-sm text-muted-foreground">Looking for assessments, courses or study paths?</p>
              <Button asChild variant="outline"><Link to="/education">Back to Education <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            </div>
          </div>
        )}

        {meta && (
          <ToolShell meta={meta} onBack={() => setActive(null)}>
            {meta.id === "merge" && <MergeTool />}
            {meta.id === "jpg-to-pdf" && <ImagesToPdfTool />}
            {meta.id === "word-to-pdf" && <WordToPdfTool />}
            {["split", "extract", "delete", "rotate", "reorder", "numbers", "pdf-to-jpg", "pdf-to-text"].includes(meta.id) && (
              <SinglePdfTool tool={meta} />
            )}
          </ToolShell>
        )}
      </div>
    </main>
  );
}
