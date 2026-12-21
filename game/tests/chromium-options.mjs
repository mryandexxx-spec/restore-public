// Codex can provide Mesa llvmpipe via a verified Vulkan ICD. Same Chromium,
// viewport, WebGL app, input, assertions and time limits on both backends.
export function chromiumOptions(args=[]){
 const executablePath=process.env.RESTORE_RESOURCE_BROWSER_PATH;
 const mesa=process.env.RESTORE_MESA_GL==='1';
 if(mesa&&!process.env.VK_DRIVER_FILES)throw Error('Missing Mesa ICD');
 return {executablePath,args:mesa?['--enable-gpu','--use-gl=angle','--use-angle=gl']:args};
}
