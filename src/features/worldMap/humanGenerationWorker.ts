import {changeHumanGeography} from '../../../product/map-human.mjs';
self.onmessage=(event:MessageEvent<Parameters<typeof changeHumanGeography>>)=>{
 try{const result=changeHumanGeography(...event.data);self.postMessage({result});}
 catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}
};
