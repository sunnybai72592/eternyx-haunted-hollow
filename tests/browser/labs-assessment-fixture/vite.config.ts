import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "node:path";
// Separate fixture build, never part of the application's normal entry or dist.
export default defineConfig({
 root:__dirname,publicDir:false,plugins:[react()],
 resolve:{alias:{"@":path.resolve(__dirname,"../../../src")}},
 server:{host:"127.0.0.1",port:4187,strictPort:true,fs:{allow:[path.resolve(__dirname,"../../..")]}},
 build:{outDir:".fixture-dist",emptyOutDir:true}
});
