import {PGlite} from '@electric-sql/pglite';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('公開資料 RPC 只接受伺服器工作階段並保護共用圖片引用及 Drive 帳號',async()=>{
  const db=new PGlite();
  const name='20261205060934_public_character_cards.sql';
  try {
    await db.exec('create role anon;create role authenticated;create role service_role;');
    const apply=()=>db.exec(readFileSync('supabase/migrations/'+name,'utf8'));
    await apply();
    const slug='test-card-12345',owner='12345678-1234-1234-1234-123456789abc',other='12345678-1234-1234-1234-123456789abd',id='12345678-1234-1234-1234-123456789ace';
    const call=async(action,args={},user=owner,lease=id)=>(await db.query('select public.manage_public_character_card($1,$2,$3,$4) as v',[action,user,lease,args])).rows[0].v;
    await db.exec('set role service_role');
    assert.equal(await call('acquire'),true);
    assert.equal(await call('acquire',{},other,other),false);
    assert.equal(await call('bind_drive',{driveActor:'actor'}),true);
    assert.equal(await call('bind_drive',{driveActor:'actor'},other),false);
    assert.equal(await call('verify_drive',{driveActor:'actor'},other),false);
    assert.equal(await call('start_image',{file:'file',driveActor:'actor',origin:'creating'}),true);
    assert.equal(await call('confirm_image',{file:'file',origin:'created',permissionId:'anyone'}),true);
    assert.equal(await call('write',{slug,generation:0,snapshot:{title:'A'},files:['file']}),true);
    // Moving a live card from per-image grants to a folder grant keeps the
    // folder referenced without removing another card's legacy grant.
    assert.equal(await call('start_image',{file:'folder',driveActor:'actor',origin:'creating'}),true);
    assert.equal(await call('confirm_image',{file:'folder',origin:'created',permissionId:'new-grant'}),true);
    assert.equal(await call('write',{slug:'test-folder-123',generation:0,snapshot:{title:'Folder'},files:['file']}),true);
    assert.equal(await call('write',{slug:'test-folder-123',generation:1,snapshot:{title:'Folder'},files:['folder']}),true);
    assert.deepEqual(await call('cleanup',{driveActor:'actor'}),[]);
    assert.equal(await call('write',{slug:'test-folder-123',generation:2,snapshot:null}),true);
    assert.equal((await call('cleanup',{driveActor:'actor'}))[0].file_id,'folder');
    assert.equal(await call('forget_image',{file:'folder'}),true);
    assert.equal(await call('write',{slug,generation:1,snapshot:null},other),false);
    assert.equal(await call('write',{slug,generation:0,snapshot:null}),false);
    assert.equal(await call('write',{slug:'test-card-54321',generation:0,snapshot:{title:'B'},files:['file']}),true);
    assert.equal(await call('write',{slug,generation:1,snapshot:null}),true);
    assert.deepEqual(await call('cleanup',{driveActor:'actor'}),[]);
    assert.equal(await call('write',{slug:'test-card-54321',generation:1,snapshot:null}),true);
    assert.equal((await call('cleanup',{driveActor:'actor'}))[0].permission_id,'anyone');
    assert.equal(await call('release'),true);
    await db.exec('set role anon');
    assert.equal((await db.query('select public.read_public_character_card($1) as v',[slug])).rows[0].v,null);
    await assert.rejects(call('status',{slug}),/permission denied/);
    await assert.rejects(db.query('select * from public.public_character_image_permissions'),/permission denied/);
    await db.exec('reset role');
    await db.exec(readFileSync('supabase/rollback/'+name,'utf8'));
    await apply();
    assert.equal((await call('status',{slug})).published,false);
  } finally {
    await db.close();
  }
});
