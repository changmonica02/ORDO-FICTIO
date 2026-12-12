import test from 'node:test';
import assert from 'node:assert/strict';
import {imageDiagnostic,imageDiagnosticError,imageDiagnosticText,clearImageDiagnostics} from './image-diagnostics.mjs';
test('diagnostics only retain safe fields and bounded history',()=>{clearImageDiagnostics();imageDiagnostic('test','成功',{count:2,etag:false,token:'private',url:'secret'});imageDiagnosticError('test',Object.assign(new Error('private message'),{code:'permission',status:403}));assert.match(imageDiagnosticText(),/count: 2/);assert.match(imageDiagnosticText(),/status: 403/);assert.doesNotMatch(imageDiagnosticText(),/private|secret/);for(let i=0;i<110;i++)imageDiagnostic('test','成功');assert.equal(imageDiagnosticText().split('\n').length,100);clearImageDiagnostics();assert.equal(imageDiagnosticText(),'');});
