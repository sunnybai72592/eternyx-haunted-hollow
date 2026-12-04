import { useEffect, useId, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import DeveloperCommandCenter from "@/components/developer/DeveloperCommandCenter";
import { developerUtilityTab } from "@/lib/developerStudioCatalog.mjs";
import WorkspaceCaptureLink from "@/components/workspace/WorkspaceCaptureLink";
import {
  ArrowLeft, Braces, Copy, FileCode2, Fingerprint, KeyRound,
  Link2, RefreshCw, ShieldAlert, Sparkles, WandSparkles
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { decodeBase64Utf8, decodeJwt as decodeJwtToken, decodeUriComponent, encodeBase64Utf8, encodeUriComponent, formatJson as formatJsonInput, generateUuids as generateUuidList } from "@/lib/developerStudioUtils.mjs";

type Feedback = { kind: "success" | "error" | "info"; message: string } | null;

const Output = ({ value, label, onCopy }: { value: string; label: string; onCopy: () => void }) => {
  const id = useId();
  return (
  <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Label htmlFor={id}>{label}</Label>
      <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onCopy} disabled={!value}>
        <Copy className="mr-2 h-4 w-4" /> Copy
      </Button>
    </div>
    <Textarea id={id} value={value} readOnly spellCheck={false} className="min-h-48 border-input bg-background font-mono text-base text-foreground" />
  </div>
  );
};

const FeedbackLine = ({ feedback }: { feedback: Feedback }) => feedback ? (
  <p role="status" aria-live="polite" className={`text-sm ${feedback.kind === "error" ? "text-rose-300" : feedback.kind === "success" ? "text-emerald-300" : "text-muted-foreground"}`}>
    {feedback.message}
  </p>
) : null;

export default function DeveloperStudio() {
  const [params, setParams] = useSearchParams();
  const utilityQuery = params.get("tool");
  const selectedUtilityTab = developerUtilityTab(utilityQuery);
  const setUtilityTab = (tab: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("tool", tab);
      return next;
    }, { replace: true });
  };
  useEffect(() => {
    if (!utilityQuery) return;
    const frame = window.requestAnimationFrame(() => document.getElementById("developer-utilities")?.scrollIntoView({ block: "start", behavior: "auto" }));
    return () => window.cancelAnimationFrame(frame);
  }, [utilityQuery]);
  const [jsonInput, setJsonInput] = useState('{"name":"ETERNYX","status":"building","tools":[]}');
  const [jsonOutput, setJsonOutput] = useState("");
  const [jsonFeedback, setJsonFeedback] = useState<Feedback>(null);
  const [base64Input, setBase64Input] = useState("");
  const [base64Output, setBase64Output] = useState("");
  const [base64Mode, setBase64Mode] = useState<"encode" | "decode">("encode");
  const [base64Feedback, setBase64Feedback] = useState<Feedback>(null);
  const [urlInput, setUrlInput] = useState("");
  const [urlOutput, setUrlOutput] = useState("");
  const [urlMode, setUrlMode] = useState<"encode" | "decode">("encode");
  const [urlFeedback, setUrlFeedback] = useState<Feedback>(null);
  const [uuidOutput, setUuidOutput] = useState("");
  const [uuidCount, setUuidCount] = useState("5");
  const [jwtInput, setJwtInput] = useState("");
  const [jwtOutput, setJwtOutput] = useState("");
  const [jwtFeedback, setJwtFeedback] = useState<Feedback>(null);
  const [copyFeedback, setCopyFeedback] = useState("");

  const copyValue = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyFeedback("Copied to clipboard.");
      window.setTimeout(() => setCopyFeedback(""), 1800);
    } catch {
      setCopyFeedback("Clipboard access was blocked. Select the output and copy it manually.");
    }
  };

  const formatJson = () => {
    try {
      setJsonOutput(formatJsonInput(jsonInput));
      setJsonFeedback({ kind: "success", message: "Valid JSON. Output formatted successfully." });
    } catch (error) {
      setJsonOutput("");
      setJsonFeedback({ kind: "error", message: error instanceof Error ? error.message : "Invalid JSON input." });
    }
  };

  const runBase64 = () => {
    try {
      setBase64Output(base64Mode === "encode" ? encodeBase64Utf8(base64Input) : decodeBase64Utf8(base64Input));
      setBase64Feedback({ kind: "success", message: base64Mode === "encode" ? "UTF-8 text encoded successfully." : "Base64 decoded successfully as UTF-8 text." });
    } catch {
      setBase64Output("");
      setBase64Feedback({ kind: "error", message: "Unable to decode this value. Check that it is valid Base64 containing UTF-8 text." });
    }
  };

  const runUrl = () => {
    try {
      setUrlOutput(urlMode === "encode" ? encodeUriComponent(urlInput) : decodeUriComponent(urlInput));
      setUrlFeedback({ kind: "success", message: urlMode === "encode" ? "Value URL-encoded successfully." : "Value URL-decoded successfully." });
    } catch {
      setUrlOutput("");
      setUrlFeedback({ kind: "error", message: "Invalid percent-encoded input. Check the escape sequences and try again." });
    }
  };

  const generateUuids = () => {
    const count = Number(uuidCount);
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      setUuidOutput("");
      return;
    }
    setUuidOutput(generateUuidList(count));
  };

  const decodeJwt = () => {
    try {
      const { header, payload } = decodeJwtToken(jwtInput);
      setJwtOutput(JSON.stringify({ header, payload }, null, 2));
      setJwtFeedback({ kind: "info", message: "Decoded locally. This does NOT verify the signature, issuer, audience, or token validity." });
    } catch (error) {
      setJwtOutput("");
      setJwtFeedback({ kind: "error", message: error instanceof Error ? error.message : "Unable to decode this JWT." });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl space-y-8 px-1 pb-16 pt-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/explore" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" /> All ecosystem pillars
          </Link>
          <WorkspaceCaptureLink title="Developer Studio" />
        </div>
        <section aria-labelledby="developer-studio-heading" className="min-w-0 rounded-3xl border border-border bg-card p-5 sm:p-10">
          <div className="relative max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-primary/10 px-3 py-1.5 text-sm font-semibold tracking-wide text-primary">
              <Sparkles className="h-3.5 w-3.5" /> Developer workspace · Browser-based
            </div>
            <h1 id="developer-studio-heading" className="text-[length:var(--eternyx-type-display)] font-semibold tracking-tight">Developer <span className="text-primary">Studio</span></h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Local developer utilities, browser HTTP testing, public GitHub intelligence, and specialist review workbenches—all with explicit execution boundaries.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-sm text-muted-foreground">
              {["JSON", "Base64 · UTF-8", "URL encoding", "UUID v4", "JWT decoding"].map((item) => (
                <span key={item} className="rounded-full border border-border bg-background px-3 py-1.5">{item}</span>
              ))}
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <p className="text-sm font-semibold tracking-wide text-primary">Practice in the browser</p>
            <h2 className="mt-2 text-xl font-semibold">ETERNYX Labs</h2>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">Write HTML, CSS and JavaScript in a restricted live preview, and practice real local security exercises without targeting a third-party server.</p>
          </div>
          <Button asChild className="min-h-11 shrink-0"><Link to="/labs">Open Labs <WandSparkles className="ml-2 h-4 w-4" /></Link></Button>
        </section>

        <DeveloperCommandCenter />

        <div id="developer-utilities" className="space-y-2 scroll-mt-28">
          <p className="text-sm font-semibold tracking-wide text-primary">Local essentials</p>
          <h2 className="text-[length:var(--eternyx-type-h1)] font-semibold">Everyday browser utilities</h2>
          <p className="text-sm text-muted-foreground">Input stays in your browser. Select a utility below or use the catalog's deep links.</p>
        </div>

        <Tabs value={selectedUtilityTab} onValueChange={setUtilityTab} className="w-full">
          <TabsList aria-label="Local developer utilities" className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-border bg-card p-1 sm:grid-cols-5">
            <TabsTrigger value="json" className="min-h-11 min-w-0 gap-2 whitespace-normal rounded-lg py-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Braces className="h-4 w-4" /><span>JSON</span></TabsTrigger>
            <TabsTrigger value="base64" className="min-h-11 min-w-0 gap-2 whitespace-normal rounded-lg py-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><FileCode2 className="h-4 w-4" /><span>Base64</span></TabsTrigger>
            <TabsTrigger value="url" className="min-h-11 min-w-0 gap-2 whitespace-normal rounded-lg py-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Link2 className="h-4 w-4" /><span>URL</span></TabsTrigger>
            <TabsTrigger value="uuid" className="min-h-11 min-w-0 gap-2 whitespace-normal rounded-lg py-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Fingerprint className="h-4 w-4" /><span>UUID</span></TabsTrigger>
            <TabsTrigger value="jwt" className="min-h-11 min-w-0 gap-2 whitespace-normal rounded-lg py-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><KeyRound className="h-4 w-4" /><span>JWT</span></TabsTrigger>
          </TabsList>

          <TabsContent value="json">
            <Card className="border-border bg-card text-foreground">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Braces className="h-5 w-5 text-primary" /> JSON Formatter & Validator</CardTitle>
                <CardDescription className="text-muted-foreground">Parse JSON, report syntax errors, and produce readable two-space indentation.</CardDescription>
              </CardHeader>
              <CardContent className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3">
                  <Label htmlFor="json-input">JSON input</Label>
                  <Textarea id="json-input" value={jsonInput} onChange={(event) => setJsonInput(event.target.value)} spellCheck={false} className="min-h-64 border-input bg-background font-mono text-base text-foreground" placeholder='{"key":"value"}' />
                  <Button onClick={formatJson} className="min-h-11 h-auto w-full whitespace-normal bg-primary py-2 text-primary-foreground hover:bg-primary/90"><WandSparkles className="mr-2 h-4 w-4" /> Validate & format</Button>
                  <FeedbackLine feedback={jsonFeedback} />
                </div>
                <Output label="Formatted JSON" value={jsonOutput} onCopy={() => void copyValue(jsonOutput)} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="base64">
            <Card className="border-border bg-card text-foreground">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><FileCode2 className="h-5 w-5 text-primary" /> Base64 Encoder & Decoder</CardTitle>
                <CardDescription className="text-muted-foreground">Encode and decode UTF-8 text, including non-English characters and emoji.</CardDescription>
              </CardHeader>
              <CardContent className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <Button aria-pressed={base64Mode === "encode"} className="min-h-11" variant={base64Mode === "encode" ? "default" : "outline"} onClick={() => { setBase64Mode("encode"); setBase64Feedback(null); }}>Encode</Button>
                    <Button aria-pressed={base64Mode === "decode"} className="min-h-11" variant={base64Mode === "decode" ? "default" : "outline"} onClick={() => { setBase64Mode("decode"); setBase64Feedback(null); }}>Decode</Button>
                  </div>
                  <Label htmlFor="base64-input">{base64Mode === "encode" ? "Text to encode" : "Base64 to decode"}</Label>
                  <Textarea id="base64-input" value={base64Input} onChange={(event) => setBase64Input(event.target.value)} spellCheck={false} className="min-h-64 border-input bg-background font-mono text-base text-foreground" />
                  <Button onClick={runBase64} className="min-h-11 h-auto w-full whitespace-normal bg-primary py-2 text-primary-foreground hover:bg-primary/90"><WandSparkles className="mr-2 h-4 w-4" /> {base64Mode === "encode" ? "Encode text" : "Decode Base64"}</Button>
                  <FeedbackLine feedback={base64Feedback} />
                </div>
                <Output label="Result" value={base64Output} onCopy={() => void copyValue(base64Output)} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="url">
            <Card className="border-border bg-card text-foreground">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Link2 className="h-5 w-5 text-primary" /> URL Encoder & Decoder</CardTitle>
                <CardDescription className="text-muted-foreground">Encode or decode a URI component using the browser's standard JavaScript functions.</CardDescription>
              </CardHeader>
              <CardContent className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <Button aria-pressed={urlMode === "encode"} className="min-h-11" variant={urlMode === "encode" ? "default" : "outline"} onClick={() => { setUrlMode("encode"); setUrlFeedback(null); }}>Encode</Button>
                    <Button aria-pressed={urlMode === "decode"} className="min-h-11" variant={urlMode === "decode" ? "default" : "outline"} onClick={() => { setUrlMode("decode"); setUrlFeedback(null); }}>Decode</Button>
                  </div>
                  <Label htmlFor="url-input">{urlMode === "encode" ? "Text to encode" : "Encoded text to decode"}</Label>
                  <Textarea id="url-input" value={urlInput} onChange={(event) => setUrlInput(event.target.value)} spellCheck={false} className="min-h-64 border-input bg-background font-mono text-base text-foreground" />
                  <Button onClick={runUrl} className="min-h-11 h-auto w-full whitespace-normal bg-primary py-2 text-primary-foreground hover:bg-primary/90"><WandSparkles className="mr-2 h-4 w-4" /> {urlMode === "encode" ? "Encode value" : "Decode value"}</Button>
                  <FeedbackLine feedback={urlFeedback} />
                </div>
                <Output label="Result" value={urlOutput} onCopy={() => void copyValue(urlOutput)} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="uuid">
            <Card className="border-border bg-card text-foreground">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Fingerprint className="h-5 w-5 text-primary" /> UUID v4 Generator</CardTitle>
                <CardDescription className="text-muted-foreground">Generate random version-4 UUIDs using the browser cryptographic random number generator.</CardDescription>
              </CardHeader>
              <CardContent className="max-w-2xl space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="uuid-count">Number of UUIDs (1–100)</Label>
                  <Input id="uuid-count" type="number" min="1" max="100" step="1" value={uuidCount} onChange={(event) => setUuidCount(event.target.value)} className="border-border bg-background text-foreground" />
                </div>
                <Button onClick={generateUuids} className="min-h-11 h-auto w-full whitespace-normal bg-primary py-2 text-primary-foreground hover:bg-primary/90"><RefreshCw className="mr-2 h-4 w-4" /> Generate UUIDs</Button>
                <Output label="Generated UUIDs" value={uuidOutput} onCopy={() => void copyValue(uuidOutput)} />
                {(Number(uuidCount) < 1 || Number(uuidCount) > 100 || !Number.isInteger(Number(uuidCount))) && <p className="text-sm text-rose-300">Enter a whole number from 1 to 100.</p>}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="jwt">
            <Card className="border-border bg-card text-foreground">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-primary" /> JWT Decoder</CardTitle>
                <CardDescription className="text-muted-foreground">Inspect the header and payload of a JSON Web Token locally.</CardDescription>
              </CardHeader>
              <CardContent className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3">
                  <Label htmlFor="jwt-input">JWT token</Label>
                  <Textarea id="jwt-input" value={jwtInput} onChange={(event) => setJwtInput(event.target.value)} spellCheck={false} className="min-h-64 border-input bg-background font-mono text-base text-foreground" placeholder="header.payload.signature" />
                  <Button onClick={decodeJwt} className="min-h-11 h-auto w-full whitespace-normal bg-primary py-2 text-primary-foreground hover:bg-primary/90"><KeyRound className="mr-2 h-4 w-4" /> Decode token</Button>
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-base leading-relaxed text-amber-200">
                    <ShieldAlert className="mr-1 inline h-4 w-4" /> Decoding is not verification. Never treat this output as proof that a token is authentic or safe.
                  </div>
                  <FeedbackLine feedback={jwtFeedback} />
                </div>
                <Output label="Decoded header & payload" value={jwtOutput} onCopy={() => void copyValue(jwtOutput)} />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {copyFeedback && <p role="status" aria-live="polite" className="text-center text-sm text-emerald-300">{copyFeedback}</p>}

        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 className="font-semibold">Privacy & security</h2>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            The five essential utilities above process pasted input locally. Catalog entries clearly distinguish local analysis from live public GitHub data and browser HTTP requests. JWT decoding does not verify signatures or token validity. Avoid pasting production secrets into shared or public devices.
          </p>
        </section>
      </div>
    </div>
  );
}
