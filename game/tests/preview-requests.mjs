// Only explicitly marked presentation fetches may be cancelled on modal close.
// Phaser/XHR loads, HTTP failures and ordinary offline failures remain failures.
export function cancelledPreview(request) {
  const url=new URL(request.url());
  return url.origin.startsWith('http://127.0.0.1:') && !url.search &&
    /^\/restore-public\/game\/actors\/[a-z0-9-]+\.webp$/.test(url.pathname) &&
    request.method()==='GET' && request.resourceType()==='fetch' &&
    request.headers()['x-restore-preview']==='1' &&
    /abort|cancel/i.test(request.failure()?.errorText??'');
}
