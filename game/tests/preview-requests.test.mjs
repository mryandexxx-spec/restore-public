import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cancelledPreview} from './preview-requests.mjs';
test('only marked, cancelled UI fetches are expected; game loads and failed downloads stay strict',()=>{
 const request={url:()=> 'http://127.0.0.1:4173/restore-public/game/actors/guardian.webp',method:()=> 'GET',resourceType:()=> 'fetch',headers:()=>({'x-restore-preview':'1'}),failure:()=>({errorText:'Load request cancelled'})};
 assert.equal(cancelledPreview(request),true);
 for(const change of [{headers:()=>({})},{resourceType:()=> 'xhr'},{failure:()=>({errorText:'net::ERR_INTERNET_DISCONNECTED'})},{url:()=> 'http://127.0.0.1:4173/restore-public/game/build-info.json'},{url:()=> 'https://other.invalid/restore-public/game/actors/guardian.webp'}])assert.equal(cancelledPreview({...request,...change}),false);
});
