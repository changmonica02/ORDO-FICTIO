import {handleGlobalMapMessage} from './workerMessageHandler';
self.onmessage=handleGlobalMapMessage;
