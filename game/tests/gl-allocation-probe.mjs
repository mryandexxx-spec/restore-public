export function measureUploads() {
  const handles = new Map(), measured = {live:0, peak:0, uploads:0, deletes:0};
  const getContext = HTMLCanvasElement.prototype.getContext;
  const seen = new WeakSet();
  HTMLCanvasElement.prototype.getContext=function(...args) {
    const gl=getContext.apply(this,args);
    if(!gl || !['webgl','webgl2','experimental-webgl'].includes(args[0]) || seen.has(gl))return gl;
    seen.add(gl);
    function size(width,height) {
      const key=gl.getParameter(gl.TEXTURE_BINDING_2D);
      if(!key||!width||!height)return;
      const bytes=width*height*4;measured.live+=bytes-(handles.get(key)||0);handles.set(key,bytes);
      measured.uploads++;measured.peak=Math.max(measured.peak,measured.live);
    }
    const tex=gl.texImage2D.bind(gl);
    gl.texImage2D=function(...a){const ret=tex(...a);if(a[0]===gl.TEXTURE_2D&&a[1]===0){
      const src=a[5];if(a.length===6)size(src?.naturalWidth||src?.width,src?.naturalHeight||src?.height);
      else size(a[3],a[4]);
    }return ret;};
    if(gl.texStorage2D){const allocate=gl.texStorage2D.bind(gl);gl.texStorage2D=function(...a){const ret=allocate(...a);if(a[0]===gl.TEXTURE_2D)size(a[3],a[4]);return ret;};}
    const del=gl.deleteTexture.bind(gl);
    gl.deleteTexture=function(key){const ret=del(key);if(handles.has(key)){measured.deletes++;measured.live-=handles.get(key);handles.delete(key);}return ret;};
    return gl;
  };
  window.glSample=()=>({...measured,tracked:handles.size});
}

