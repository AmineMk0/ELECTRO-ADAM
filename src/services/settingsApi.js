import { catalogRequest } from './catalogApi';

// Reuse the existing session/CSRF transport; Laravel recognizes the standard PUT method override.
export function saveSettingsRequest(path,values){
  const body=new FormData();body.append('_method','PUT');
  Object.entries(values).forEach(([key,value])=>body.append(key,value===null?'':typeof value==='boolean'?(value?'1':'0'):String(value)));
  return catalogRequest(`admin/${path}`,{method:'POST',admin:true,body});
}
