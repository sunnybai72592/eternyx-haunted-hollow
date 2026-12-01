export function sum(values){if(!Array.isArray(values)||values.length!==3||!values.every(Number.isSafeInteger))throw Error("Invalid fixed fixture.");return values.reduce((a,b)=>a+b,0);}
