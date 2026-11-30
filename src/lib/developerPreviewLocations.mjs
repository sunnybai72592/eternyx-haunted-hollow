// Bounded source-map line attribution. No URL/source text is retained.
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function originalLineTable(mapText){
  const map=JSON.parse(mapText);
  let source=0,line=0,column=0;
  return map.mappings.split(";").map(row=>{
    const candidates=new Set();
    for(const segment of row.split(",")){
      if(!segment)continue;
      const fields=[];let value=0,shift=0;
      for(const char of segment){
        const digit=alphabet.indexOf(char);
        if(digit<0||shift>25)throw new Error("Invalid source map");
        value+=(digit&31)*2**shift;
        if(digit&32){shift+=5;continue;}
        fields.push(value%2?-(value>>1):value>>1);value=0;shift=0;
      }
      if(shift||![1,4,5].includes(fields.length))throw new Error("Invalid source map segment");
      if(fields.length>=4){source+=fields[1];line+=fields[2];column+=fields[3];if(source===0&&line>=0&&column>=0)candidates.add(line+1);}
    }
    return candidates.size===1?[...candidates][0]:null;
  });
}
export function previewModuleLocation(line,baseLine,locations){
  if(!Number.isSafeInteger(line)||line<1||!Number.isSafeInteger(baseLine)||baseLine<1)return null;
  return locations[line-baseLine]||null;
}
export function previewScriptBaseLine(emptyDocument){
  // The existing builder ends with an empty classic script when supplied "".
  const suffix="<script></script></body></html>";
  if(!emptyDocument.endsWith(suffix))throw new Error("Unexpected preview document");
  const prefix=emptyDocument.slice(0,-suffix.length)+"<script>";
  return prefix.split(/\r\n|\r|\n/).length;
}
